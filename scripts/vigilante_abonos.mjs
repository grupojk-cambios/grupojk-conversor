// VIGILANTE DE ABONOS DEL MAYOR (pedido de Kelvin, 16/12): "si ves que el bot tiene un error al recibir abonos, avísame al grupo
// de avisos, mínima alerta envíame".
//
// Revisa las ejecuciones NUEVAS del workflow del mayor (desde la última vez que corrió) y avisa al grupo de avisos si:
//   1. una ejecución FALLÓ (error de n8n), en cualquier grupo;
//   2. un nodo del camino del abono falló en silencio (Leer Pago, Guardar Movimientos, Enviar...);
//   3. un cliente mandó la FOTO de un pago con monto y no se anotó en su saldo (y el bot tampoco avisó "PAGO SIN ENTENDER");
//   4. un cliente mandó un RST/RCT y el bot no lo anotó, no lo publicó y no le pidió nada al cliente;
//   5. los movimientos se armaron pero no se guardaron;
//   6. el mayor lleva mucho rato sin recibir NINGÚN mensaje (Evolution "sorda").
// Y LEE TUS RESPUESTAS (Kelvin, 16/12): si en el grupo de avisos le respondes a un aviso del vigilante CITÁNDOLO ("ok, procedo
// yo") y le explicas qué hiciste (texto o AUDIO, citando o en los 10 min siguientes), lo anota en privado/notas_vigilante.md para
// entrenar el bot después y le pone ✅ a tu mensaje. Los audios los pasa a texto el workflow de n8n "Vigilante: transcribir audio
// de avisos" (la ruta de su webhook está en privado/vigilante.env; si está apagado, el audio se reintenta en la próxima vuelta).
// No cambia nada del bot. Las llaves salen de privado/evo.env (Evolution) y de C:\Users\USER\.claude.json (n8n); el estado
// (hasta dónde revisó y qué ya avisó) queda en privado/vigilante_abonos.json.
//
// Uso:  node scripts/vigilante_abonos.mjs                 # revisa lo nuevo y AVISA por WhatsApp
//       node scripts/vigilante_abonos.mjs --prueba --min 300   # revisa los últimos 300 min y solo imprime (no manda nada)

import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = n => { const i = process.argv.indexOf('--' + n); return i === -1 ? null : process.argv[i + 1]; };
const PRUEBA = process.argv.includes('--prueba');
const VERBOSO = process.argv.includes('--verboso');
const GRUPO_AVISOS = '120363413942097019@g.us';
const WF_MAYOR = 'HIERZLV4lwtuBRbZ';
const SILENCIO_MIN = 45;                       // sin NINGUNA ejecucion del mayor en tanto rato (de 8 a 19) = algo anda mal
const RUTA_ESTADO = path.join(raiz, 'privado', 'vigilante_abonos.json');

// ---------- llaves (nunca se imprimen) ----------
const env = {};
for (const l of fs.readFileSync(path.join(raiz, 'privado', 'evo.env'), 'utf8').split(/\r?\n/)) { const i = l.indexOf('='); if (i > 0) env[l.slice(0, i).trim()] = l.slice(i + 1).trim(); }
const cfg = fs.readFileSync(path.join(os.homedir(), '.claude.json'), 'utf8');
const N8N_URL = (cfg.match(/"N8N_API_URL"\s*:\s*"([^"]+)"/) || [])[1], N8N_KEY = (cfg.match(/"N8N_API_KEY"\s*:\s*"([^"]+)"/) || [])[1];
if (!N8N_URL || !N8N_KEY || !env.EVO_URL || !env.EVO_KEY || !env.EVO_INST) { console.error('Faltan llaves (n8n en .claude.json o privado/evo.env).'); process.exit(1); }
const BASE = N8N_URL.replace(/\/$/, '') + (/\/api\/v1$/.test(N8N_URL) ? '' : '/api/v1');
async function n8n(ruta) {
  const r = await fetch(BASE + ruta, { headers: { 'X-N8N-API-KEY': N8N_KEY, Accept: 'application/json' }, signal: AbortSignal.timeout(60000) });
  if (!r.ok) throw new Error('n8n ' + ruta.split('?')[0] + ' -> HTTP ' + r.status);
  return r.json();
}
async function evo(ruta, cuerpo) {
  const r = await fetch(env.EVO_URL.replace(/\/$/, '') + ruta + '/' + encodeURIComponent(env.EVO_INST), {
    method: 'POST', headers: { 'Content-Type': 'application/json; charset=utf-8', apikey: env.EVO_KEY },
    body: JSON.stringify(cuerpo), signal: AbortSignal.timeout(60000)
  });
  if (!r.ok) throw new Error('Evolution ' + ruta + ' -> HTTP ' + r.status);
  return r.json();
}
// manda un aviso al grupo y se acuerda de su id (para reconocer cuando Kelvin le responde citándolo)
async function avisar(texto) {
  if (PRUEBA) { console.log('\n[NO SE MANDA, PRUEBA]\n' + texto); return; }
  const r = await evo('/message/sendText', { number: GRUPO_AVISOS, text: texto });
  const id = r && r.key && r.key.id;
  if (id) estado.avisos = (estado.avisos || []).concat([{ id: String(id), ts: Date.now(), texto: texto.slice(0, 1500) }]).filter(a => Date.now() - a.ts < 4 * 86400000);
}
// el webhook que pasa un audio a texto (workflow "Vigilante: transcribir audio de avisos")
const vEnv = {};
try { for (const l of fs.readFileSync(path.join(raiz, 'privado', 'vigilante.env'), 'utf8').split(/\r?\n/)) { const i = l.indexOf('='); if (i > 0) vEnv[l.slice(0, i).trim()] = l.slice(i + 1).trim(); } } catch (e) {}
async function transcribir(id) {
  if (!vEnv.AUDIO_RUTA) throw new Error('falta AUDIO_RUTA en privado/vigilante.env');
  const url = N8N_URL.replace(/\/$/, '').replace(/\/api\/v1$/, '') + '/webhook/' + vEnv.AUDIO_RUTA;
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id }), signal: AbortSignal.timeout(120000) });
  if (!r.ok) throw new Error('transcribir -> HTTP ' + r.status + (r.status === 404 ? ' (¿el workflow está apagado?)' : ''));
  const j = await r.json();
  if (!j || !String(j.texto || '').trim()) throw new Error('el audio salió vacío');
  return String(j.texto).trim();
}

// ---------- utilidades ----------
const hhmm = ms => new Date(ms - 5 * 3600000).toISOString().slice(11, 16);
const horaEc = ms => new Date(ms - 5 * 3600000).getUTCHours();
const tapar = s => String(s || '').replace(/\s+/g, ' ').replace(/[^\s@]+@[^\s@]+\.[a-z]{2,}/gi, '[correo]').replace(/\d[\d .\-]{5,}\d/g, '[núm]').slice(0, 90);
const salida = (rd, nodo) => { try { return (rd[nodo][0].data.main[0] || []).map(i => i.json || {}); } catch (e) { return null; } };
const errorDe = (rd, nodo) => { try { const e = rd[nodo][0].error; return e ? String(e.message || e.description || 'error').slice(0, 140) : null; } catch (e) { return null; } };
const corrio = (rd, nodo) => !!(rd[nodo] && rd[nodo].length);
const NODOS_ABONO = ['Descargar Foto', 'Foto a Binario', 'Leer Pago', 'Saldo del Cliente', 'Armar Movimientos', 'Guardar Movimientos', 'Decidir Publicacion', 'Enviar', 'Reenviar sin Cita', 'Actualizar Fila'];

// ---------- estado ----------
let estado = { ultimoId: 0, avisados: [], silencioAvisado: 0, avisos: [], notasVistas: [], hilo: null, ultimaCorrida: 0, falloAudioAvisado: 0 };
try { estado = Object.assign(estado, JSON.parse(fs.readFileSync(RUTA_ESTADO, 'utf8'))); } catch (e) {}
const ahora = Date.now();
const desdeMs = PRUEBA ? ahora - Number(arg('min') || 120) * 60000 : (estado.ultimoId ? 0 : ahora - 20 * 60000);

// ---------- 1) las ejecuciones nuevas del mayor ----------
let lista = [], cursor = null;
for (let p = 0; p < 20; p++) {
  const r = await n8n('/executions?workflowId=' + WF_MAYOR + '&limit=100' + (cursor ? '&cursor=' + cursor : ''));
  const datos = r.data || [];
  lista.push(...datos);
  cursor = r.nextCursor;
  const masVieja = datos[datos.length - 1];
  if (!cursor || !masVieja) break;
  if (!PRUEBA && estado.ultimoId && Number(masVieja.id) <= estado.ultimoId) break;
  if ((PRUEBA || !estado.ultimoId) && Date.parse(masVieja.startedAt) < desdeMs) break;
}
const ultimaEjecucion = lista.length ? Math.max(...lista.map(e => Date.parse(e.startedAt) || 0)) : 0;
const nuevas = lista.filter(e => (!PRUEBA && estado.ultimoId) ? Number(e.id) > estado.ultimoId : Date.parse(e.startedAt) >= desdeMs)
  .filter(e => e.status !== 'running' && e.status !== 'waiting' && e.status !== 'new')
  .sort((a, b) => Number(a.id) - Number(b.id));

// ---------- 2) revisar cada una ----------
const hallazgos = [];
let revisadas = 0, abonos = 0;
for (const e of nuevas) {
  let x;
  try { x = await n8n('/executions/' + e.id + '?includeData=true'); } catch (err) { continue; }
  revisadas++;
  const rd = (((x.data || {}).resultData) || {}).runData || {};
  const ent = (salida(rd, 'Cuando lo Llama el Bot') || [{}])[0] || {};
  const grupo = ent.grupo || {};
  const fila = (salida(rd, 'Decidir') || salida(rd, 'Entender Mensaje') || [{}])[0] || {};
  const ms = Date.parse(e.startedAt) || 0;
  const quien = (grupo.nombre || 'grupo ?') + (fila.cliente_nombre && !String(grupo.nombre || '').includes(fila.cliente_nombre) ? ' / ' + fila.cliente_nombre : '');
  const donde = quien + ', ' + hhmm(ms) + ' (ejecución ' + e.id + ')';
  const add = (clave, texto) => { if (!estado.avisados.includes(clave)) hallazgos.push({ clave, texto }); };

  // 1. la ejecucion fallo
  if (e.status === 'error' || e.status === 'crashed') {
    const r = (x.data || {}).resultData || {};
    const msg = r.error ? String(r.error.message || r.error.description || '').slice(0, 160) : '';
    add('err:' + e.id, '❌ Falló el mayor en "' + (r.lastNodeExecuted || '?') + '"' + (msg ? ': ' + msg : '') + ' — ' + donde + (fila.texto ? '\nMensaje: "' + tapar(fila.texto) + '"' : ''));
    continue;
  }
  const esCliente = grupo.tipo === 'cliente' && grupo.proveedor !== true;
  const delCliente = fila.autor_rol === 'cliente' || fila.autor_rol === 'operador_extra';
  if (!esCliente) continue;
  // 2. un nodo del camino del abono fallo "en silencio" (sigue de largo con el error)
  for (const n of NODOS_ABONO) { const er = errorDe(rd, n); if (er) add('nodo:' + e.id + ':' + n, '⚠️ Falló "' + n + '": ' + er + ' — ' + donde); }
  const movs = salida(rd, 'Armar Movimientos') || [];
  const pagos = movs.filter(m => m && m.tipo === 'pago');
  // 5. se armaron movimientos y no se guardaron
  if (movs.some(m => m && m.tipo) && !corrio(rd, 'Guardar Movimientos'))
    add('noguardo:' + e.id, '⚠️ Se armó ' + movs.filter(m => m && m.tipo).map(m => m.tipo + ' ' + m.monto_usd + '$').join(', ') + ' pero NO se guardó en el saldo — ' + donde);
  if (!delCliente) continue;
  const env = (salida(rd, 'Decidir Publicacion') || []);
  const textos = env.map(i => String(i.texto || i.caption || '')).join('\n');
  const yaAviso = /PAGO SIN ENTENDER/.test(textos);
  // 3. foto de pago con monto que no se anoto
  if (fila.tipo === 'captura' && corrio(rd, '¿Foto de Pago?')) {
    abonos++;
    let foto = null;
    try { const j = salida(rd, 'Leer Pago')[0]; foto = JSON.parse(String(j.content || j.text || '').replace(/```json/gi, '').replace(/```/g, '').trim()); } catch (er) { foto = null; }
    const fueAFoto = corrio(rd, 'Descargar Foto');
    // (Kelvin, 21/12) la foto de un retiro que ya mandó escrito (mismo banco y monto, últimas 2 h) no es un abono: el bot no la anota a propósito
    const bancoEc = b => (String(b || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().match(/pichincha|guayaquil|produbanco|pacifico|bolivariano|solidario|\bjep\b|austro|internacional/) || [])[0] || '';
    const msFoto = Date.parse(fila.fecha_mensaje) || ms;
    const esDelRetiro = !!foto && !!bancoEc(foto.banco) && (salida(rd, 'Retiros Recientes') || []).some(r => r && r.id && r.mensaje_id !== fila.mensaje_id && r.estado !== 'anulado'
      && (fila.autor_numero ? String(r.autor_numero || '') === String(fila.autor_numero) : r.autor_rol === fila.autor_rol)
      && msFoto - Date.parse(r.fecha_mensaje) <= 2 * 3600000 && msFoto - Date.parse(r.fecha_mensaje) >= -1000
      && ((r.datos || {}).registros || []).some(x => (x.tipo === 'rst' || x.tipo === 'rct') && bancoEc(x.banco) === bancoEc(foto.banco) && Math.abs(Number(x.monto_usd) - Number(foto.monto)) < 0.01));
    if (fueAFoto && !corrio(rd, 'Leer Pago') && !yaAviso) add('foto:' + e.id, '⚠️ Foto de un cliente que no se pudo leer (no pasó por "Leer Pago") — ' + donde);
    else if (foto && (foto.tipo === 'comprobante' || foto.tipo === 'rst') && Number(foto.monto) > 0 && !pagos.length && !yaAviso && !esDelRetiro && !(foto.tipo === 'rst' && /envíelo todo escrito/.test(textos)))   // (21/12) un RST en foto: el bot ya lo pidió escrito
      add('foto:' + e.id, '⚠️ Foto de PAGO de ' + foto.monto + ' ' + (foto.moneda || '') + (foto.banco ? ' (' + foto.banco + ')' : '') + ' que NO se anotó en su saldo — ' + donde);
    else if (fueAFoto && corrio(rd, 'Leer Pago') && !foto && !yaAviso) add('foto:' + e.id, '⚠️ La IA no pudo leer la foto de un cliente (¿era un pago?) — ' + donde);
    if (VERBOSO) console.log(e.id, hhmm(ms), 'FOTO', grupo.nombre, 'descargo=' + fueAFoto, 'leyo=' + JSON.stringify(foto), 'pagos=' + pagos.length, 'aviso=' + yaAviso);
  }
  // 4. RST/RCT del cliente sin anotar, sin publicar y sin pedirle nada
  if (['rst', 'rct', 'mixto'].includes(fila.tipo)) {
    abonos++;
    const alCliente = env.some(i => i.jid && i.jid === grupo.grupo_jid);
    const aBanco = env.some(i => i.etapa && i.etapa !== 'ensayo' && i.jid && i.jid !== grupo.grupo_jid && i.jid !== GRUPO_AVISOS);
    const avisoAvisos = env.some(i => i.jid === GRUPO_AVISOS && i.etapa !== 'ensayo');
    const hizoAlgo = pagos.length || alCliente || aBanco || avisoAvisos || ['repetido', 'confirmar_banco', 'verificar', 'anulado'].includes(env.map(i => i.estado_fila).find(Boolean));
    if (!hizoAlgo && corrio(rd, 'Hace Falta Publicar?') && corrio(rd, 'Decidir Publicacion'))
      add('rst:' + e.id, '⚠️ ' + fila.tipo.toUpperCase() + ' de un cliente que el bot NO anotó, NO publicó y NO le pidió nada — ' + donde + '\nMensaje: "' + tapar(fila.texto) + '"');
    if (VERBOSO) console.log(e.id, hhmm(ms), fila.tipo, grupo.nombre, 'pagos=' + pagos.length, 'cli=' + alCliente, 'banco=' + aBanco, 'av=' + avisoAvisos, JSON.stringify(env.map(i => [i.etapa, i.estado_fila])));
  }
}

// ---------- 3) silencio ----------
const h = horaEc(ahora);
if (h >= 8 && h < 19 && ultimaEjecucion && ahora - ultimaEjecucion > SILENCIO_MIN * 60000 && ahora - (estado.silencioAvisado || 0) > 60 * 60000) {
  hallazgos.push({ clave: null, texto: '🔇 El mayor no recibe NINGÚN mensaje desde las ' + hhmm(ultimaEjecucion) + ' (' + Math.round((ahora - ultimaEjecucion) / 60000) + ' min). Puede que Evolution esté "sorda": revisa si los abonos están llegando.' });
  if (!PRUEBA) estado.silencioAvisado = ahora;
}

// ---------- 4) avisar y guardar ----------
// ---------- 5) TUS RESPUESTAS a los avisos del vigilante (Kelvin, 16/12) ----------
// Solo lo que escribe Kelvin desde su teléfono (fromMe y el id NO empieza por "3EB0", que es lo que manda el bot por Evolution).
// Una pieza es suya si CITA un aviso del vigilante o del bot (16/12), o si llega sin citar nada en los 10 min siguientes a otra pieza de ese aviso.
const RUTA_NOTAS = path.join(raiz, 'privado', 'notas_vigilante.md');
// (Kelvin, 16/12) APAGADO: lo reemplaza el aprendizaje del bot en n8n ("Mayor Aprender", de la otra sesion), que lee las mismas
// respuestas al momento. Para volver a encenderlo: LEER_RESPUESTAS = true.
const LEER_RESPUESTAS = false;
let notasNuevas = 0;
if (LEER_RESPUESTAS) try {
  const r = await evo('/chat/findMessages', { where: { key: { remoteJid: GRUPO_AVISOS } }, page: 1, offset: 80 });
  const desdeNotas = Math.max(ahora - 24 * 3600000, (estado.ultimaCorrida || ahora) - 3 * 3600000);
  const recs = ((r.messages && r.messages.records) || []).map(m => ({ m, ts: Number(m.messageTimestamp) * 1000 }))
    .filter(x => x.ts >= desdeNotas).sort((a, b) => a.ts - b.ts);
  const avisosPorId = new Map((estado.avisos || []).map(a => [a.id, a]));
  for (const { m, ts } of recs) {
    const id = String((m.key && m.key.id) || '');
    if (!m.key || !m.key.fromMe || !id || /^3EB0/i.test(id) || (estado.notasVistas || []).includes(id)) continue;
    const msg = m.message || {};
    const ci = m.contextInfo || (msg.extendedTextMessage || {}).contextInfo || (msg.audioMessage || {}).contextInfo || {};
    let aviso = null;
    if (ci.stanzaId && avisosPorId.has(String(ci.stanzaId))) aviso = avisosPorId.get(String(ci.stanzaId));
    else if (ci.stanzaId && /^3EB0/i.test(String(ci.stanzaId))) {
      // (16/12) tambien la respuesta a CUALQUIER aviso del bot en el grupo (el retiro borrado, el RST repetido...): Kelvin le
      // respondio con audios al aviso de Julio E y no se anotaban
      const q = recs.find(x => String(x.m.key && x.m.key.id) === String(ci.stanzaId));
      const qm = (q && q.m.message) || ci.quotedMessage || {};
      const qt = String(qm.conversation || (qm.extendedTextMessage || {}).text || (qm.imageMessage || {}).caption || '').trim();
      aviso = { id: String(ci.stanzaId), ts: q ? q.ts : ts, texto: (qt || '(aviso del bot sin texto)').slice(0, 1500) };
    }
    else if (!ci.stanzaId && estado.hilo && ts - estado.hilo.ultimo <= 10 * 60000) aviso = avisosPorId.get(estado.hilo.avisoId) || estado.hilo.aviso || null;
    if (!aviso) continue;
    let texto = String(msg.conversation || (msg.extendedTextMessage || {}).text || (msg.imageMessage || {}).caption || '').trim(), como = 'texto';
    if (msg.audioMessage) {
      como = 'audio';
      try { texto = await transcribir(id); }
      catch (er) {
        // no se marca como visto: se reintenta en la proxima vuelta. Se le avisa a Kelvin una vez por hora.
        console.log('Audio sin transcribir: ' + er.message);
        if (!PRUEBA && ahora - (estado.falloAudioAvisado || 0) > 3600000) {
          estado.falloAudioAvisado = ahora;
          await avisar('🎤 No pude pasar tu audio a texto (' + er.message + '). Si el workflow "Vigilante: transcribir audio de avisos" está apagado, actívalo en n8n; lo reintento en 15 min.');
        }
        continue;
      }
    }
    if (!texto) { estado.notasVistas = (estado.notasVistas || []).concat([id]); continue; }
    // un "sí" / "no" pelado es la respuesta a otra pregunta del bot (registro de clientes nuevos), no una explicacion
    if (como === 'texto' && /^(si|sí|no|ok)[.!]*$/i.test(texto) && !avisosPorId.has(aviso.id)) { estado.notasVistas = (estado.notasVistas || []).concat([id]); continue; }
    if (PRUEBA) { console.log('[NOTA, PRUEBA] ' + hhmm(ts) + ' (' + como + ') sobre el aviso de las ' + hhmm(aviso.ts) + ': ' + texto.slice(0, 200)); continue; }
    let bloque = '';
    if (!estado.hilo || estado.hilo.avisoId !== aviso.id) {
      bloque += '\n## ' + new Date(aviso.ts - 5 * 3600000).toISOString().slice(0, 10) + ' ' + hhmm(aviso.ts) + ' — aviso del ' + (avisosPorId.has(aviso.id) ? 'vigilante' : 'bot') + '\n\n' + aviso.texto.split('\n').map(l => '> ' + l).join('\n') + '\n\n';
    }
    bloque += '- **Kelvin (' + hhmm(ts) + ', ' + como + '):** ' + texto.replace(/\s*\n\s*/g, ' ') + '\n';
    if (!fs.existsSync(RUTA_NOTAS)) fs.writeFileSync(RUTA_NOTAS, '# Notas del vigilante de abonos\n\nLo que Kelvin explicó al responder los avisos del vigilante en el grupo de avisos. Sirve para ENTRENAR el bot: en la revisión, leer cada nota, ajustar el bot (con su prueba) y marcarla como `[HECHO]`.\n', 'utf8');
    fs.appendFileSync(RUTA_NOTAS, bloque, 'utf8');
    estado.hilo = { avisoId: aviso.id, ultimo: ts, aviso };
    estado.notasVistas = (estado.notasVistas || []).concat([id]).slice(-500);
    notasNuevas++;
    try { await evo('/message/sendReaction', { key: { remoteJid: GRUPO_AVISOS, fromMe: true, id }, reaction: '✅' }); } catch (er) { console.log('No pude reaccionar: ' + er.message); }
  }
} catch (er) { console.log('No pude leer tus respuestas: ' + er.message); }
if (notasNuevas) console.log('Notas nuevas anotadas: ' + notasNuevas);

if (process.argv.includes('--probar-notas')) await avisar('🛡️ PRUEBA DEL VIGILANTE: respóndeme CITANDO este mensaje con un texto (por ejemplo "ok, procedo yo") y después un audio corto, sin citar. Si te pongo ✅, quedó anotado.');
if (process.argv.includes('--inicio')) await avisar('🛡️ VIGILANTE DE ABONOS activo' + (arg('hasta') ? ' hasta las ' + arg('hasta') : '') + '. Reviso cada 15 min los abonos del mayor y aviso aquí cualquier error.');
console.log('Revisadas ' + revisadas + ' ejecuciones (' + abonos + ' abonos de clientes). Hallazgos: ' + hallazgos.length + '.');
if (hallazgos.length) {
  // OJO: NO cambiar el encabezado "🛡️ VIGILANTE DE ABONOS": "Mayor Aprender" (bot principal) reconoce por ese texto las respuestas de Kelvin a este aviso.
  const texto = '🛡️ VIGILANTE DE ABONOS (' + hhmm(ahora) + ')\n\n' + hallazgos.slice(0, 12).map(x => x.texto).join('\n\n') + (hallazgos.length > 12 ? '\n\n…y ' + (hallazgos.length - 12) + ' más.' : '');
  await avisar(texto);
}
if (!PRUEBA) {
  if (nuevas.length) estado.ultimoId = Math.max(estado.ultimoId, ...nuevas.map(e => Number(e.id)));
  else if (!estado.ultimoId && lista.length) estado.ultimoId = Math.max(...lista.map(e => Number(e.id)));
  // una que todavia se esta procesando no se salta: la proxima vez se empieza justo antes de ella
  const enCurso = lista.filter(e => ['running', 'waiting', 'new'].includes(e.status) && (!estado.ultimoId || Number(e.id) <= estado.ultimoId)).map(e => Number(e.id));
  if (enCurso.length) estado.ultimoId = Math.min(estado.ultimoId, Math.min(...enCurso) - 1);
  estado.avisados = estado.avisados.concat(hallazgos.map(x => x.clave).filter(Boolean)).slice(-500);
  estado.ultimaCorrida = ahora;
  fs.writeFileSync(RUTA_ESTADO, JSON.stringify(estado, null, 1));
}
