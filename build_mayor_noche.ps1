# ============================================================================
#  WORKFLOW "Mayor: pasar RST al abrir"  (Cambios JK)  -  FASE 2
# ============================================================================
#  Los RST que llegan fuera de horario se publican en el grupo COBRAR MAÑANA. Los de Pichincha, Pacifico,
#  Bolivariano, Solidario, Austro... se vencen el MISMO dia (llevan "cobrar hoy" y se quedan ahi). Los de
#  Guayaquil y Produbanco duran 24 horas: la fila queda en estado 'en_cobrar_manana' y este workflow los pasa a
#  su grupo del banco cuando abre (lunes a sabado 9:05; domingo 10:05).
#
#    Cada Mañana -> Leer RST en Espera -> Leer Grupos Destino -> Claves Cobrar Mañana -> Redis Leer Cobrar Mañana
#      -> Leer Cobrar Mañana -> Armar Envios -> Enviar al Banco
#                    -> (Armar Mapa -> Redis Guardar Publicacion) y (Marcar Publicado) y (Armar Vigilancia -> Anotar Vigilancia)
#                    y (Armar Avisos Cobrar Mañana -> Enviar en Cobrar Mañana)
#
#  - (21/12, Kelvin) En COBRAR MAÑANA el bot responde citando cada RST que pasa: "➡️ Pasado a GUAYAQUIL". Si el cobrador ya le
#    habia puesto ✅ alli (lo cobro de noche), se pasa IGUAL a su banco para que sume en el corte de hoy, pero el bot le pone ✅
#    de una (para que el cobrador sepa) y lo anota cobrado a nombre de quien lo marco.
#
#  - (24/12, Kelvin) VERIFICANDO DEPOSITO: a los clientes que mandaron su comprobante fuera de horario (el mayor les dijo que se verificaba al
#    abrir) se les manda, 5 minutos despues de abrir, el sticker "Verificando su depósito": uno por grupo, aunque mandaran varias fotos.
#      Toca Abrir? -> Leer Comprobantes de Noche -> Leer Grupos de Clientes -> Armar Verificando -> Enviar Verificando
#
#  - Solo trabaja en modo 'real' ($MAYOR_MODO en mayor_comun.ps1): en ensayo no hay filas esperando.
#  - Un RST de mas de 36 horas ya no se pasa (el codigo esta vencido): se avisa en el grupo de avisos.
#  - El destino sale SIEMPRE de la tabla grupos_mayor (por nombre), nunca de un id escrito aqui.
#
#  Genera workflow_mayor_noche.json. Se sube con scripts\desplegar_mayor_noche.ps1.
#  Se crea INACTIVO (tiene un cron): Kelvin lo activa a mano en n8n cuando pase el mayor a modo real.
# ============================================================================
$ErrorActionPreference = 'Stop'

. (Join-Path $PSScriptRoot 'mayor_comun.ps1')
$HORAS_MAPA_PUBLICACION = 24 * 7

$supaCred  = @{ supabaseApi = @{ id = 'JCvvp9JkZ15OpA9E'; name = 'Supabase Cambios JK' } }
$redisCred = @{ redis = @{ id = 'SKkvpS5A65SOcmJs'; name = 'Redis memoria para Cambios JK' } }

# ===================== CODIGO: ARMAR ENVIOS =====================
$armarEnviosCode = @'
// ===== LOS RST QUE ESPERAN EN COBRAR MAÑANA Y SE PASAN A SU BANCO AL ABRIR =====
// Lee las filas 'en_cobrar_manana' (los retiros de Guayaquil y Produbanco de la noche) y arma, por cada retiro,
// el bloque para su grupo del banco. No manda nada: lo manda "Enviar al Banco".
const MODO = '__MODO__';
const GRUPO_AVISOS = '__GRUPO_AVISOS__';
const HORAS_MAX = 36;                       // un codigo de 24 h con mas de 36 h ya esta vencido
__PUBLICAR_COMUN__
if (MODO !== 'real') return [];
const destinos = {};
try { for (const it of $('Leer Grupos Destino').all()){ const g = it.json || {}; if (g.grupo_jid && g.nombre && g.activo !== false) destinos[quitar(g.nombre)] = g.grupo_jid; } } catch(e){}
let filas = [];
try { filas = $('Leer RST en Espera').all().map(i => i.json).filter(r => r && r.id && !r.error); } catch(e){ filas = []; }
const ahora = Date.now();
// (21/12) COBRAR MAÑANA: de cada fila, su publicacion alli (Redis pubCli:<grupo>:<mensaje>, la guarda el mayor al publicar) y las
// marcas del equipo en ese grupo (Evolution). Si ya le pusieron ✅ (reaccion, o respuesta citandolo con un emoji o "cobrado"), el RST
// se pasa igual a su banco (suma en el corte de hoy) pero ya cobrado: el bot le pone ✅ alla y lo anota cobrado. La ❌ no cuenta.
const leerJson = v => { if (!v) return null; if (typeof v === 'object') return v; try { return JSON.parse(v); } catch(e){ return null; } };
const pubsDe = {};
try {
  const claves = $('Claves Cobrar Mañana').all().map(i => i.json || {});
  const vals = $('Redis Leer Cobrar Mañana').all().map(i => i.json || {});
  claves.forEach((c, i) => { const v = leerJson((vals[i] || {}).pubs); if (c.fila_id && v && Array.isArray(v.pubs)) pubsDe[c.fila_id] = v.pubs; });
} catch(e){}
const marcasCM = {};          // id de la publicacion -> { cobrado, emoji, por, por_nombre }
try {
  const resp = $('Leer Cobrar Mañana').first().json || {};
  const recs = ((resp.messages && resp.messages.records) || []).slice().sort((a, b) => (a.messageTimestamp || 0) - (b.messageTimestamp || 0));
  const esX = e => /[❌✖❎🚫⛔]/u.test(String(e || ''));
  const estados = {};         // id -> { <quien>: marca }: cada persona tiene su reaccion (quitarla borra la suya); gana la mas nueva
  for (const m of recs){
    const k = m.key || {};
    if (k.fromMe === true && /^3EB0/.test(String(k.id || ''))) continue;      // lo que puso el propio bot
    const quien = [k.participantAlt, k.participant, k.remoteJidAlt].map(x => String(x || '')).find(x => /@s\.whatsapp\.net$/.test(x)) || '';
    const por = k.fromMe === true ? 'kelvin' : quien.replace(/\D/g, '');
    const base = { por, por_nombre: String(m.pushName || '').slice(0, 60), ts: (m.messageTimestamp || 0) * 1000 };
    const msg = m.message || {};
    if (msg.reactionMessage){
      const obj = msg.reactionMessage.key && msg.reactionMessage.key.id;
      const emoji = String(msg.reactionMessage.text || '').trim();
      if (!obj) continue;
      const e = estados[obj] = estados[obj] || {};
      if (!emoji) delete e['r:' + por]; else e['r:' + por] = Object.assign(base, { cobrado: !esX(emoji), emoji });
      continue;
    }
    const texto = String(msg.conversation || (msg.extendedTextMessage && msg.extendedTextMessage.text) || '').trim();
    const ctx = m.contextInfo || (msg.extendedTextMessage && msg.extendedTextMessage.contextInfo) || {};
    if (!texto || !ctx.stanzaId) continue;
    const t = quitar(texto);
    const soloEmoji = !/[\p{L}\p{N}]/u.test(texto) && /\p{Extended_Pictographic}/u.test(texto);
    let marca = null;
    if (soloEmoji) marca = { cobrado: !esX(texto), emoji: texto.slice(0, 8) };
    else if (/\b(cobrad[oa]s?|cobre|pagad[oa]s?|retirad[oa]s?)\b/.test(t) && !/\bno\b/.test(t)) marca = { cobrado: true, emoji: '✅' };
    if (marca) (estados[ctx.stanzaId] = estados[ctx.stanzaId] || {})['t:' + base.ts + ':' + por] = Object.assign(base, marca);
  }
  for (const id of Object.keys(estados)){
    const ult = Object.values(estados[id]).sort((a, b) => b.ts - a.ts)[0];
    if (ult) marcasCM[id] = ult;
  }
} catch(e){}
const cmJid = destinos[GRUPO_COBRAR_MANANA] || '';
const out = [];
const aviso = (fila, texto, estado) => out.push({ json: { tipo: 'texto', jid: GRUPO_AVISOS, texto, fila_id: fila.id, estado_fila: estado, grupo_destino: '' } });
for (const f of filas){
  const nombre = String(f.cliente_nombre || 'Cliente');
  const edadH = (ahora - Date.parse(f.creado)) / 3600000;
  const todos = (((f.datos || {}).registros) || []).filter(r => r.tipo === 'rst' || r.tipo === 'rct');
  const regs = todos.filter(r => DURA_24H.indexOf(claveBanco(r)) !== -1 && faltan(r).length === 0 && revisar(r).length === 0);
  // JEP: el cliente pidio hacer un RST de noche. Su codigo dura 15 minutos: aqui solo se le PIDE al cobrador que vaya al cajero.
  const jepRst = todos.filter(r => r.tipo === 'rst' && claveBanco(r) === 'jep');
  const pideJep = jepRst.length > 0 || quiereJep(f.texto);
  if (!regs.length && !pideJep){ aviso(f, '⚠️ ' + nombre + ': tenía un RST esperando en COBRAR MAÑANA pero no encuentro qué pasar al banco. Revísalo a mano.', 'sin_grupo'); continue; }
  if (!(edadH <= HORAS_MAX)){ aviso(f, '⚠️ ' + nombre + ': su RST de ' + regs.map(r => r.banco).concat(pideJep ? ['JEP'] : []).join(', ') + ' llevaba más de ' + HORAS_MAX + ' horas esperando en COBRAR MAÑANA y ya está vencido: NO se pasó al banco. Pídele uno nuevo.', 'vencido'); continue; }
  // su publicacion en COBRAR MAÑANA, por banco (una fila puede traer dos retiros)
  const pubsCM = (pubsDe[f.id] || []).filter(p => p && p.mensaje_id && quitar(p.destino) === GRUPO_COBRAR_MANANA);
  const usadas = {};
  const pubDe = reg => { const p = pubsCM.find(x => !usadas[x.mensaje_id] && quitar(x.banco) === claveBanco(reg)); if (p) usadas[p.mensaje_id] = 1; return p || null; };
  for (const reg of regs){
    const dueno = GRUPO_DEL_BANCO[claveBanco(reg)], jid = dueno ? destinos[dueno] : null;
    if (!jid){ aviso(f, '⚠️ ' + nombre + ': su RST de ' + reg.banco + ' NO se pasó (no encuentro el grupo ' + NOMBRE_GRUPO(dueno || claveBanco(reg)) + '). Pásalo a mano.', 'sin_grupo'); continue; }
    const pub = pubDe(reg);
    const marca = pub ? marcasCM[pub.mensaje_id] : null;
    const yaCobrado = (marca && marca.cobrado) ? { cobro: 'cobrado', cobro_en: new Date(ahora).toISOString(), cobro_emoji: marca.emoji || '✅',
                                                   cobrado_por: marca.por || null, cobrado_por_nombre: marca.por_nombre || '' } : null;
    const conCaja = reg.tipo === 'rst' || (reg.tipo === 'rct' && reg.monto_usd !== null && reg.monto_usd !== undefined);
    out.push({ json: { tipo: 'texto', jid, texto: bloque(nombre, reg, false), fila_id: f.id, estado_fila: 'publicado', grupo_destino: NOMBRE_GRUPO(dueno),
                       cm_jid: pub ? (pub.grupo_jid || cmJid) : '', cm_id: pub ? String(pub.mensaje_id) : '', ya_cobrado: yaCobrado,
                       // n_retiros (21/12): si el banco pide corregirlo o dice que se dañó, su abono sale del saldo solo si el mensaje traia UN retiro
                       mapa: { cliente_jid: f.grupo_jid, cliente_nombre: nombre, id_msg_cliente: f.mensaje_id, banco: reg.banco, tipo: reg.tipo, fila_id: f.id, destino: NOMBRE_GRUPO(dueno), n_retiros: todos.length },
                       // El reloj de estos codigos (24 h) corre desde que el cliente los mando: se vigilan desde que llegan a su banco.
                       // El RCT con monto entra solo para la caja/corte, sin alerta (como en el mayor, 30/11). Si ya estaba cobrado, entra cobrado.
                       vigila: conCaja ? { banco: claveBanco(reg), recibido: f.fecha_mensaje || f.creado, resumen: nombre + ' · ' + String(reg.banco || '').toUpperCase() + (reg.tipo === 'rct' ? ' RCT' : '') + ' ' + fmtMonto(reg.monto_usd) + '$',
                                           sinAlerta: reg.tipo === 'rct', yaCobrado: yaCobrado || undefined } : undefined } });
  }
  if (pideJep){
    const dueno = GRUPO_DEL_BANCO.jep, jid = destinos[dueno];
    if (!jid){ aviso(f, '⚠️ ' + nombre + ': su pedido de JEP NO se pasó (no encuentro el grupo ' + NOMBRE_GRUPO(dueno) + '). Avísale al cobrador a mano.', 'sin_grupo'); continue; }
    const montos = jepRst.map(r => r.monto_usd).filter(m => m !== null && m !== undefined);
    out.push({ json: { tipo: 'texto', jid, texto: jepSolicitud(nombre, montos), fila_id: f.id, estado_fila: regs.length ? 'publicado' : 'jep_esperando', grupo_destino: NOMBRE_GRUPO(dueno),
                       mapa: { cliente_jid: f.grupo_jid, cliente_nombre: nombre, id_msg_cliente: f.mensaje_id, banco: 'JEP', tipo: 'rst', fila_id: f.id, destino: NOMBRE_GRUPO(dueno), jep: 'solicitud' },
                       // Si en 30 minutos el cobrador no contesta, "Mayor: alertas de vencimiento" avisa en el grupo de avisos.
                       vigila: { banco: 'jep_pedido', recibido: new Date(ahora).toISOString(), resumen: nombre + ' · JEP' + (montos.length ? ' ' + fmtMonto(montos[0]) + '$' : '') } } });
  }
}
return out;
'@
$armarEnviosCode = $armarEnviosCode.Replace('__PUBLICAR_COMUN__', $publicarJs).Replace('__MODO__', $MAYOR_MODO).Replace('__GRUPO_AVISOS__', $GRUPO_AVISOS)

# ===================== CODIGO: ARMAR MAPA =====================
# ===================== CODIGO: ARMAR VIGILANCIA =====================
$armarVigilanciaCode = Get-ArmarVigilanciaCode 'Armar Envios'
# (21/12) Solo aqui: el RST que ya se cobro en COBRAR MAÑANA entra a la tabla ya cobrado (cobro_en = hoy: suma en el corte de hoy).
$anclaVig = '  out.push({ json: fila });'
if(-not $armarVigilanciaCode.Contains($anclaVig)){ throw 'Armar Vigilancia: no encuentro donde anotar el ya cobrado' }
$armarVigilanciaCode = $armarVigilanciaCode.Replace($anclaVig, "  if (acc.vigila.yaCobrado) Object.assign(fila, acc.vigila.yaCobrado);`n" + $anclaVig)

# ===================== CODIGO: CLAVES COBRAR MAÑANA =====================
$clavesCmCode = @'
// (21/12) Por cada RST en espera: la clave de Redis donde el mayor guardo su publicacion en COBRAR MAÑANA (pubCli:<grupo>:<mensaje>),
// y el grupo COBRAR MAÑANA (para leer alli si el equipo ya le puso ✅). Sin filas, no sigue (no hay nada que pasar).
const quitar = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
let cm = '';
try { for (const it of $('Leer Grupos Destino').all()){ const g = it.json || {}; if (g.grupo_jid && quitar(g.nombre) === 'cobrar manana') cm = g.grupo_jid; } } catch(e){}
let filas = [];
try { filas = $('Leer RST en Espera').all().map(i => i.json).filter(r => r && r.id && !r.error); } catch(e){ filas = []; }
return filas.map(f => ({ json: { fila_id: f.id, clave: 'pubCli:' + f.grupo_jid + ':' + f.mensaje_id, cm_jid: cm } }));
'@

# ===================== CODIGO: ARMAR AVISOS COBRAR MAÑANA =====================
$avisosCmCode = @'
// (21/12, Kelvin) Despues de pasar cada RST a su banco: si ya estaba cobrado en COBRAR MAÑANA, el bot le pone ✅ en el banco (para
// que el cobrador sepa que no hay que cobrarlo) y en COBRAR MAÑANA responde citando la publicacion: "➡️ Pasado a GUAYAQUIL".
// Si el envio al banco fallo, no dice nada (queda error_envio para revisarlo).
const out = [];
const entradas = $input.all();
for (let i = 0; i < entradas.length; i++){
  let acc = null;
  try { acc = $('Armar Envios').itemMatching(i).json; } catch(e){ continue; }
  const r = entradas[i].json || {};
  const id = (r.key && r.key.id) || (r.data && r.data.key && r.data.key.id) || '';
  if (!acc || !acc.mapa || !id || r.error) continue;
  if (acc.ya_cobrado) out.push({ json: { tipo: 'reaccion', jid: acc.jid, reaccionar_id: id, emoji: '✅' } });
  if (acc.cm_id && acc.cm_jid) out.push({ json: { tipo: 'texto', jid: acc.cm_jid, citar: acc.cm_id,
                                                  texto: '➡️ Pasado a ' + acc.grupo_destino + (acc.ya_cobrado ? ' (ya estaba cobrado ✅)' : '') } });
}
return out;
'@

# ===================== CODIGO: ARMAR MAPA =====================
$armarMapaCode = @'
// De cada RST que llego bien al grupo del banco se anota "este mensaje corresponde a este cliente", para poder
// avisarle cuando el banco responda "Verificar" o "se dañó" (lo hace el workflow "Mayor: escuchar y registrar").
const out = [];
const entradas = $input.all();
for (let i = 0; i < entradas.length; i++){
  let acc = null;
  try { acc = $('Armar Envios').itemMatching(i).json; } catch(e){ continue; }
  const r = entradas[i].json || {};
  const id = (r.key && r.key.id) || (r.data && r.data.key && r.data.key.id) || '';
  if (acc && acc.mapa && id && !r.error) out.push({ json: { clave: 'mayorPub:' + id, valor: JSON.stringify(acc.mapa) } });
}
return out;
'@

# ===================== CODIGO: VERIFICANDO SU DEPOSITO (24/12) =====================
. (Join-Path $PSScriptRoot 'horario_jk.ps1')
$verificandoCode = @'
// Los comprobantes que llegaron con el negocio cerrado y se empiezan a verificar AHORA: un sticker por grupo de cliente.
__HORARIO_JK__
const MODO = '__MODO__';
const STICKER_VERIFICANDO = '__STICKER_BASE__sticker-verificando-su-deposito.webp';
if (MODO !== 'real') return [];
const ahora = Date.now();
const leer = n => { try { return $(n).all().map(i => i.json).filter(r => r && r.grupo_jid && !r.error); } catch(e){ return []; } };
const grupos = new Set(leer('Leer Grupos de Clientes').filter(g => g.activo !== false && g.publicar === true && g.tipo === 'cliente').map(g => g.grupo_jid));
const jids = [];
for (const f of leer('Leer Comprobantes de Noche')){
  const h = horarioDe(Date.parse(f.fecha_mensaje || f.creado));
  // llego cerrado, y la apertura que le tocaba es la de hace un momento (ejecutado a mano a otra hora no repite nada)
  const desde = ahora - h.proximaApertura;
  if (h.abierto || !(desde >= 0 && desde < 30 * 60000)) continue;
  if (grupos.has(f.grupo_jid) && jids.indexOf(f.grupo_jid) === -1) jids.push(f.grupo_jid);
}
return jids.map(jid => ({ json: { jid, sticker: STICKER_VERIFICANDO } }));
'@
$verificandoCode = $verificandoCode.Replace('__HORARIO_JK__', $horarioJs).Replace('__MODO__', $MAYOR_MODO).Replace('__STICKER_BASE__', $STICKER_BASE)

$nota = @'
## Mayor: pasar RST al abrir (FASE 2)
Los RST que llegaron **fuera de horario** esperan en el grupo **COBRAR MAÑANA**.

- Los de **Guayaquil y Produbanco** (el codigo dura 24 horas): este workflow los pasa a su grupo del banco 5 minutos despues de abrir (normal: lunes a sabado 9:05, domingo 10:05; sigue tambien el horario eventual, y un dia cerrado no pasa nada).
- Los de **Pichincha, Pacifico, Bolivariano, Solidario, Austro...** se vencen el mismo dia: llevan "cobrar hoy" y se quedan en COBRAR MAÑANA (no pasan por aqui).
- **JEP**: su codigo dura 15 minutos, asi que de noche solo se le avisa al cliente cuando abrimos; aqui se le **pide al cobrador** (en el grupo de JEP) que vaya a un cajero y avise. El RST lo manda el cliente despues.
- Un RST de mas de 36 horas ya no se pasa: se avisa en el grupo de avisos.
- **En COBRAR MAÑANA** el bot responde citando cada RST que pasa: "➡️ Pasado a GUAYAQUIL".
- **Si ya se cobro de noche** (el equipo le puso ✅ en COBRAR MAÑANA): se pasa igual a su banco, para que sume en el corte de hoy, pero el bot le pone ✅ alla de una y lo anota cobrado a nombre de quien lo marco.
- **Comprobantes de la noche** (24/12): al cliente que mandó la foto de su pago fuera de horario se le manda, al abrir, el sticker "Verificando su depósito" (uno por grupo).
- Cada RST de 24 horas que llega a su banco se anota para las **alertas de vencimiento** (tabla `vigilancia_rst_mayor`).

Solo trabaja en **modo real**. Se crea INACTIVO: se activa a mano cuando el mayor pase a modo real. Se genera con `build_mayor_noche.ps1`.
'@

$nodes = @(
  [ordered]@{
    parameters = @{ content = $nota; height = 440; width = 520; color = 4 }
    id = 'd2e3f4a5-0000-4c00-8c00-mayornoche00'; name = 'Nota'; type = 'n8n-nodes-base.stickyNote'; typeVersion = 1; position = @(-40,-120)
  },
  [ordered]@{
    parameters = @{ rule = @{ interval = @( ,@{ field = 'cronExpression'; expression = $cronAlAbrir } ) } }
    id = 'd2e3f4a5-0001-4c00-8c00-mayornoche01'; name = 'Cada Mañana'; type = 'n8n-nodes-base.scheduleTrigger'; typeVersion = 1.1; position = @(0,300)
  },
  [ordered]@{
    parameters = @{ jsCode = $tocaAbrirJs }
    id = 'd2e3f4a5-0011-4c00-8c00-mayornoche11'; name = 'Toca Abrir?'; type = 'n8n-nodes-base.code'; typeVersion = 2; position = @(0,480)
  },
  [ordered]@{
    parameters = @{ resource = 'row'; operation = 'getAll'; tableId = 'transacciones_mayor_por_whatsapp'; returnAll = $true; filterType = 'string'; filterString = 'estado=eq.en_cobrar_manana&order=creado.asc' }
    id = 'd2e3f4a5-0002-4c00-8c00-mayornoche02'; name = 'Leer RST en Espera'; type = 'n8n-nodes-base.supabase'; typeVersion = 1; position = @(176,300)
    onError = 'continueRegularOutput'; alwaysOutputData = $true; credentials = $supaCred
  },
  [ordered]@{
    parameters = @{ resource = 'row'; operation = 'getAll'; tableId = 'grupos_mayor'; returnAll = $true; filterType = 'string'; filterString = 'tipo=eq.destino' }
    id = 'd2e3f4a5-0003-4c00-8c00-mayornoche03'; name = 'Leer Grupos Destino'; type = 'n8n-nodes-base.supabase'; typeVersion = 1; position = @(352,300)
    executeOnce = $true; onError = 'continueRegularOutput'; alwaysOutputData = $true; credentials = $supaCred
  },
  [ordered]@{
    parameters = @{ jsCode = $clavesCmCode }
    id = 'd2e3f4a5-0011-4c00-8c00-mayornoche11'; name = 'Claves Cobrar Mañana'; type = 'n8n-nodes-base.code'; typeVersion = 2; position = @(528,300)
  },
  [ordered]@{
    # (21/12) La publicacion de cada RST en COBRAR MAÑANA (la guardo el mayor al publicarlo). Si no esta, igual se pasa al banco.
    parameters = @{ operation = 'get'; key = '={{ $json.clave }}'; propertyName = 'pubs'; keyType = 'string'; options = @{} }
    id = 'd2e3f4a5-0012-4c00-8c00-mayornoche12'; name = 'Redis Leer Cobrar Mañana'; type = 'n8n-nodes-base.redis'; typeVersion = 1; position = @(704,300)
    onError = 'continueRegularOutput'; alwaysOutputData = $true; credentials = $redisCred
  },
  [ordered]@{
    # (21/12) Los ultimos mensajes de COBRAR MAÑANA (Evolution, solo lectura): las ✅ del equipo. "offset" es el tamaño de la pagina.
    # Si falla, igual se pasan los RST (sin saber si ya se cobraron, como antes).
    parameters = @{ method = 'POST'; url = 'http://evolution-api:8080/chat/findMessages/BOT%20JK%20Kelvin'; authentication = 'genericCredentialType'; genericAuthType = 'httpHeaderAuth'; sendHeaders = $true
                    headerParameters = @{ parameters = @( @{ name = 'Content-Type'; value = 'application/json' } ) }; sendBody = $true; specifyBody = 'json'
                    jsonBody = '={{ JSON.stringify({ where: { key: { remoteJid: $("Claves Cobrar Mañana").first().json.cm_jid || "nadie" } }, offset: 400, page: 1 }) }}'; options = @{} }
    id = 'd2e3f4a5-0013-4c00-8c00-mayornoche13'; name = 'Leer Cobrar Mañana'; type = 'n8n-nodes-base.httpRequest'; typeVersion = 4; position = @(880,300)
    executeOnce = $true; onError = 'continueRegularOutput'; retryOnFail = $true; maxTries = 2; waitBetweenTries = 1000; alwaysOutputData = $true
    credentials = $evoHeaderCred
  },
  [ordered]@{
    parameters = @{ jsCode = $armarEnviosCode }
    id = 'd2e3f4a5-0004-4c00-8c00-mayornoche04'; name = 'Armar Envios'; type = 'n8n-nodes-base.code'; typeVersion = 2; position = @(1056,300)
  },
  [ordered]@{
    parameters = @{ method = 'POST'; url = 'http://evolution-api:8080/message/sendText/BOT%20JK%20Kelvin'; authentication = 'genericCredentialType'; genericAuthType = 'httpHeaderAuth'; sendHeaders = $true
                    headerParameters = @{ parameters = @( @{ name = 'Content-Type'; value = 'application/json' } ) }; sendBody = $true; specifyBody = 'json'
                    jsonBody = '={{ JSON.stringify({ number: $json.jid, text: $json.texto }) }}'; options = @{} }
    id = 'd2e3f4a5-0005-4c00-8c00-mayornoche05'; name = 'Enviar al Banco'; type = 'n8n-nodes-base.httpRequest'; typeVersion = 4; position = @(1232,300)
    onError = 'continueRegularOutput'; retryOnFail = $true; maxTries = 2; waitBetweenTries = 1000; alwaysOutputData = $true
    credentials = $evoHeaderCred
  },
  [ordered]@{
    # Filtro MANUAL (10/12): con filterType 'string' el nodo de Supabase de esta version de n8n va PEGANDO el filtro de un item
    # al del siguiente ("id=eq.1?id=eq.2..."): solo se marcaba la PRIMERA fila y las demas se volvian a pasar al otro dia.
    # Una fila con 2 envios (Guayaquil + Produbanco, o RST + JEP): si uno fallo, "error_envio" no lo pisa el siguiente.
    parameters = @{ resource = 'row'; operation = 'update'; tableId = 'transacciones_mayor_por_whatsapp'; filterType = 'manual'; matchType = 'allFilters'
                    filters = @{ conditions = @( @{ keyName = 'id'; condition = 'eq'; keyValue = '={{ $("Armar Envios").item.json.fila_id }}' },
                                                 @{ keyName = 'estado'; condition = 'neq'; keyValue = 'error_envio' } ) }
                    dataToSend = 'defineBelow'
                    fieldsUi = @{ fieldValues = @(
                      @{ fieldId = 'estado'; fieldValue = '={{ $json.error ? "error_envio" : $("Armar Envios").item.json.estado_fila }}' },
                      @{ fieldId = 'grupo_destino'; fieldValue = '={{ $("Armar Envios").item.json.grupo_destino || "" }}' } ) } }
    id = 'd2e3f4a5-0006-4c00-8c00-mayornoche06'; name = 'Marcar Publicado'; type = 'n8n-nodes-base.supabase'; typeVersion = 1; position = @(1408,120)
    onError = 'continueRegularOutput'; credentials = $supaCred
  },
  [ordered]@{
    parameters = @{ jsCode = $armarMapaCode }
    id = 'd2e3f4a5-0007-4c00-8c00-mayornoche07'; name = 'Armar Mapa'; type = 'n8n-nodes-base.code'; typeVersion = 2; position = @(1408,300)
  },
  [ordered]@{
    parameters = @{ operation = 'set'; key = '={{ $json.clave }}'; value = '={{ $json.valor }}'; keyType = 'string'; expire = $true; ttl = ($HORAS_MAPA_PUBLICACION * 3600) }
    id = 'd2e3f4a5-0008-4c00-8c00-mayornoche08'; name = 'Redis Guardar Publicacion'; type = 'n8n-nodes-base.redis'; typeVersion = 1; position = @(1584,300)
    onError = 'continueRegularOutput'; credentials = $redisCred
  },
  # Alertas de vencimiento: el RST de 24 h que acaba de llegar a su banco se anota para vigilarlo (sale de "Armar Envios").
  [ordered]@{
    parameters = @{ jsCode = $armarVigilanciaCode }
    id = 'd2e3f4a5-0009-4c00-8c00-mayornoche09'; name = 'Armar Vigilancia'; type = 'n8n-nodes-base.code'; typeVersion = 2; position = @(1408,480)
  },
  [ordered]@{
    parameters = @{ resource = 'row'; operation = 'create'; tableId = 'vigilancia_rst_mayor'; dataToSend = 'autoMapInputData'; inputsToIgnore = '' }
    id = 'd2e3f4a5-0010-4c00-8c00-mayornoche10'; name = 'Anotar Vigilancia'; type = 'n8n-nodes-base.supabase'; typeVersion = 1; position = @(1584,480)
    onError = 'continueRegularOutput'; credentials = $supaCred
  },
  # (21/12) En COBRAR MAÑANA: "➡️ Pasado a X" citando cada RST; y la ✅ en el banco al que ya estaba cobrado.
  [ordered]@{
    parameters = @{ jsCode = $avisosCmCode }
    id = 'd2e3f4a5-0014-4c00-8c00-mayornoche14'; name = 'Armar Avisos Cobrar Mañana'; type = 'n8n-nodes-base.code'; typeVersion = 2; position = @(1408,660)
  },
  [ordered]@{
    parameters = @{ method = 'POST'; url = '={{ "http://evolution-api:8080/message/" + ($json.tipo === "reaccion" ? "sendReaction" : "sendText") + "/BOT%20JK%20Kelvin" }}'; authentication = 'genericCredentialType'; genericAuthType = 'httpHeaderAuth'; sendHeaders = $true
                    headerParameters = @{ parameters = @( @{ name = 'Content-Type'; value = 'application/json' } ) }; sendBody = $true; specifyBody = 'json'
                    jsonBody = '={{ JSON.stringify($json.tipo === "reaccion" ? { key: { remoteJid: $json.jid, fromMe: true, id: $json.reaccionar_id }, reaction: ($json.emoji || "✅") } : Object.assign({ number: $json.jid, text: $json.texto }, $json.citar ? { quoted: { key: { id: $json.citar } } } : {})) }}'; options = @{} }
    id = 'd2e3f4a5-0015-4c00-8c00-mayornoche15'; name = 'Enviar en Cobrar Mañana'; type = 'n8n-nodes-base.httpRequest'; typeVersion = 4; position = @(1584,660)
    onError = 'continueRegularOutput'; retryOnFail = $true; maxTries = 2; waitBetweenTries = 1000
    credentials = $evoHeaderCred
  },
  # (24/12) "Verificando su depósito" al abrir, a quien mandó su comprobante de noche.
  [ordered]@{
    # Hasta 6 dias atras, por si estuvo cerrado varios dias seguidos (feriados).
    parameters = @{ resource = 'row'; operation = 'getAll'; tableId = 'transacciones_mayor_por_whatsapp'; returnAll = $true; filterType = 'string'
                    filterString = '={{ "estado=eq.a_captures&tipo=eq.captura&creado=gte." + new Date(Date.now() - 6 * 86400000).toISOString() + "&order=id.asc" }}' }
    id = 'd2e3f4a5-0016-4c00-8c00-mayornoche16'; name = 'Leer Comprobantes de Noche'; type = 'n8n-nodes-base.supabase'; typeVersion = 1; position = @(176,860)
    onError = 'continueRegularOutput'; alwaysOutputData = $true; credentials = $supaCred
  },
  [ordered]@{
    parameters = @{ resource = 'row'; operation = 'getAll'; tableId = 'grupos_mayor'; returnAll = $true; filterType = 'string'; filterString = 'tipo=eq.cliente&publicar=eq.true' }
    id = 'd2e3f4a5-0017-4c00-8c00-mayornoche17'; name = 'Leer Grupos de Clientes'; type = 'n8n-nodes-base.supabase'; typeVersion = 1; position = @(352,860)
    executeOnce = $true; onError = 'continueRegularOutput'; alwaysOutputData = $true; credentials = $supaCred
  },
  [ordered]@{
    parameters = @{ jsCode = $verificandoCode }
    id = 'd2e3f4a5-0018-4c00-8c00-mayornoche18'; name = 'Armar Verificando'; type = 'n8n-nodes-base.code'; typeVersion = 2; position = @(528,860)
  },
  [ordered]@{
    parameters = @{ method = 'POST'; url = 'http://evolution-api:8080/message/sendSticker/BOT%20JK%20Kelvin'; authentication = 'genericCredentialType'; genericAuthType = 'httpHeaderAuth'; sendHeaders = $true
                    headerParameters = @{ parameters = @( @{ name = 'Content-Type'; value = 'application/json' } ) }; sendBody = $true; specifyBody = 'json'
                    jsonBody = '={{ JSON.stringify({ number: $json.jid, sticker: $json.sticker }) }}'
                    options = @{ timeout = 60000; batching = @{ batch = @{ batchSize = 1; batchInterval = 1500 } } } }
    id = 'd2e3f4a5-0019-4c00-8c00-mayornoche19'; name = 'Enviar Verificando'; type = 'n8n-nodes-base.httpRequest'; typeVersion = 4; position = @(704,860)
    onError = 'continueRegularOutput'; retryOnFail = $false
    credentials = $evoHeaderCred
  }
)

$connections = [ordered]@{
  'Cada Mañana'         = @{ main = @( ,@( @{ node='Toca Abrir?'; type='main'; index=0 } ) ) }
  'Toca Abrir?'         = @{ main = @( ,@( @{ node='Leer RST en Espera'; type='main'; index=0 }, @{ node='Leer Comprobantes de Noche'; type='main'; index=0 } ) ) }
  'Leer Comprobantes de Noche' = @{ main = @( ,@( @{ node='Leer Grupos de Clientes'; type='main'; index=0 } ) ) }
  'Leer Grupos de Clientes' = @{ main = @( ,@( @{ node='Armar Verificando'; type='main'; index=0 } ) ) }
  'Armar Verificando'   = @{ main = @( ,@( @{ node='Enviar Verificando'; type='main'; index=0 } ) ) }
  'Leer RST en Espera'  = @{ main = @( ,@( @{ node='Leer Grupos Destino'; type='main'; index=0 } ) ) }
  'Leer Grupos Destino' = @{ main = @( ,@( @{ node='Claves Cobrar Mañana'; type='main'; index=0 } ) ) }
  'Claves Cobrar Mañana' = @{ main = @( ,@( @{ node='Redis Leer Cobrar Mañana'; type='main'; index=0 } ) ) }
  'Redis Leer Cobrar Mañana' = @{ main = @( ,@( @{ node='Leer Cobrar Mañana'; type='main'; index=0 } ) ) }
  'Leer Cobrar Mañana'  = @{ main = @( ,@( @{ node='Armar Envios'; type='main'; index=0 } ) ) }
  'Armar Envios'        = @{ main = @( ,@( @{ node='Enviar al Banco'; type='main'; index=0 } ) ) }
  'Enviar al Banco'     = @{ main = @( ,@( @{ node='Armar Mapa'; type='main'; index=0 }, @{ node='Marcar Publicado'; type='main'; index=0 }, @{ node='Armar Vigilancia'; type='main'; index=0 }, @{ node='Armar Avisos Cobrar Mañana'; type='main'; index=0 } ) ) }
  'Armar Mapa'          = @{ main = @( ,@( @{ node='Redis Guardar Publicacion'; type='main'; index=0 } ) ) }
  'Armar Vigilancia'    = @{ main = @( ,@( @{ node='Anotar Vigilancia'; type='main'; index=0 } ) ) }
  'Armar Avisos Cobrar Mañana' = @{ main = @( ,@( @{ node='Enviar en Cobrar Mañana'; type='main'; index=0 } ) ) }
}

$wf = [ordered]@{
  name = 'Mayor: pasar RST al abrir'
  nodes = $nodes
  connections = $connections
  settings = [ordered]@{ executionOrder = 'v1'; timezone = 'America/Guayaquil' }
}
$salida = Join-Path $PSScriptRoot 'workflow_mayor_noche.json'
$json = $wf | ConvertTo-Json -Depth 40
[System.IO.File]::WriteAllText($salida, $json, (New-Object System.Text.UTF8Encoding($false)))
Write-Host ('JSON generado: ' + $salida + ' | nodos: ' + $nodes.Count)
