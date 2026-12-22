// REVISION DIARIA DEL MAYOR (pedido de Kelvin, 24/11): "que la revision tambien incluya el mayor, para estudiarla juntos".
//
// Baja de Evolution lo que se escribio en los grupos del mayor (clientes y bancos) en las ultimas 24 horas y corre
// sobre cada mensaje el MISMO codigo que usa el bot (los nodos "Entender Mensaje", "Hace Falta Publicar?" y
// "Decidir Publicacion" de workflow_mayor.json), asi el informe dice que habria hecho el bot en modo REAL con cada
// mensaje de un cliente. Tambien cuenta cuantos RST de los grupos de bancos recibieron una reaccion de "cobrado"
// (para saber si las alertas de vencimiento van a ser utiles o ruidosas), las vistas previas de ensayo que salieron
// en el grupo de avisos y los errores de n8n. Desde el 26/11 tambien mide los PEDIDOS A PAISES (cuentas de beneficiario):
// que tan bien los lee el bot y si coinciden con lo que el equipo paso a mano a cada grupo de pais.
// NO cambia nada: ni el bot, ni los workflows, ni manda mensajes.
//
// Uso (desde la raiz del proyecto):
//     node scripts/revisar_mayor_dia.mjs              # ultimas 24 horas
//     node scripts/revisar_mayor_dia.mjs --horas 72
//
// Las llaves salen de privado/evo.env (Evolution) y de C:\Users\USER\.claude.json (n8n). La lista de grupos sale de
// sql/privado/mayor_*.sql (los INSERT de grupos_mayor). Nada de eso se sube a GitHub. El informe queda en
// Entrenamiento para el bot/informes/AAAA-MM-DD_mayor.md; trae textos de clientes, asi que los numeros largos y los correos se tapan.

import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = n => { const i = process.argv.indexOf('--' + n); return i === -1 ? null : process.argv[i + 1]; };
const HORAS = Number(arg('horas') || 24);
const GRUPO_AVISOS = '120363413942097019@g.us';
const WORKFLOWS = { 'Mayor: escuchar y registrar': 'HIERZLV4lwtuBRbZ', 'Mayor: pasar RST al abrir': 'Pgmw9X5zuiRsrct4', 'Mayor: alertas de vencimiento': 'OPZUsQIyPOB8zj9r' };
const BANCOS_CON_ALERTA = ['pichincha', 'pacifico', 'guayaquil', 'produbanco', 'bolivariano', 'jep'];

// ---------- credenciales (nunca se imprimen) ----------
function leerEnv(ruta) {
  const env = {};
  for (const l of fs.readFileSync(ruta, 'utf8').split(/\r?\n/)) { const i = l.indexOf('='); if (i > 0) env[l.slice(0, i).trim()] = l.slice(i + 1).trim(); }
  return env;
}
const rutaEnv = path.join(raiz, 'privado', 'evo.env');
if (!fs.existsSync(rutaEnv)) { console.error('Falta privado/evo.env (EVO_URL, EVO_INST, EVO_KEY).'); process.exit(1); }
const env = leerEnv(rutaEnv);
for (const k of ['EVO_URL', 'EVO_INST', 'EVO_KEY']) if (!env[k]) { console.error('privado/evo.env no tiene ' + k); process.exit(1); }
async function evo(ruta, cuerpo) {
  const r = await fetch(env.EVO_URL.replace(/\/$/, '') + ruta + '/' + encodeURIComponent(env.EVO_INST), {
    method: 'POST', headers: { 'Content-Type': 'application/json', apikey: env.EVO_KEY }, body: JSON.stringify(cuerpo || {}), signal: AbortSignal.timeout(60000)
  });
  if (!r.ok) throw new Error('Evolution ' + ruta + ' -> HTTP ' + r.status);
  return r.json();
}

// ---------- utilidades ----------
const ecuador = ms => new Date(ms - 5 * 3600000);
const hhmm = ms => ecuador(ms).toISOString().slice(11, 16);
const dia = ms => ecuador(ms).toISOString().slice(0, 10);
const quitar = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
// Correos y billeteras se tapan enteros (no llevan digitos suficientes para que el # los esconda).
const taparLlaves = s => String(s || '').replace(/[^\s@/]+@[^\s@/]+\.[a-z]{2,}/gi, '[correo]').replace(/\b[a-z0-9]{26,}\b/gi, '[billetera]');
const limpio = (s, n) => taparLlaves(String(s || '').replace(/\n+/g, ' / ')).replace(/\d[\d .\-]{5,}\d/g, '[núm]').slice(0, n || 160);
const tapar = s => taparLlaves(String(s || '').replace(/\n+/g, ' / ')).replace(/\d/g, '#').slice(0, 170);
const pct = (a, n) => (n ? Math.round((100 * a) / n) + '%' : '-');
const contar = (lista, f) => { const o = {}; for (const x of lista) { const k = f(x); o[k] = (o[k] || 0) + 1; } return o; };
const top = (obj, n) => Object.entries(obj).sort((a, b) => b[1] - a[1]).slice(0, n);
const mediana = l => { if (!l.length) return null; const s = [...l].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };
const p90 = l => { if (!l.length) return null; const s = [...l].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(s.length * 0.9))]; };

// ---------- 0) los grupos y el codigo REAL del bot ----------
function leerGrupos() {
  const carpeta = path.join(raiz, 'sql', 'privado');
  const grupos = new Map();
  if (!fs.existsSync(carpeta)) return grupos;
  // (los numeros pueden ser varios separados por coma, y un LID: grupo de José García, 01/12)
  const rx = /\(\s*'([^']+@g\.us)'\s*,\s*'((?:[^']|'')*)'\s*,\s*'(cliente|tasas|destino)'\s*,\s*(?:null|'([\d,]*)')\s*,\s*(?:null|'([\d,]*)')\s*,\s*(?:null|'([\d,]*)')\s*\)/g;
  for (const f of fs.readdirSync(carpeta).filter(x => /^mayor_.*\.sql$/.test(x)).sort()) {
    const txt = fs.readFileSync(path.join(carpeta, f), 'utf8');
    for (const m of txt.matchAll(rx)) grupos.set(m[1], { grupo_jid: m[1], nombre: m[2].replace(/''/g, "'"), tipo: m[3], cliente_whatsapp: m[4] || null, operador_extra_whatsapp: m[5] || null, operadora_whatsapp: m[6] || null, activo: true, publicar: true });
  }
  return grupos;
}
const grupos = leerGrupos();
function leerGruposReal() {
  // (jid -> desde cuando: la hora del archivo SQL, que es mas o menos cuando Kelvin lo corrio)
  const carpeta = path.join(raiz, 'sql', 'privado'), real = new Map();
  if (!fs.existsSync(carpeta)) return real;
  for (const f of fs.readdirSync(carpeta).filter(x => /^mayor_real_.*\.sql$/.test(x)).sort()) {
    const desdeArchivo = fs.statSync(path.join(carpeta, f)).mtimeMs;
    const txt = fs.readFileSync(path.join(carpeta, f), 'utf8').split('\n').filter(l => !/^\s*--/.test(l)).join('\n');
    if (/set\s+publicar\s*=\s*false\s+where\s+publicar\s*=\s*true/i.test(txt)) real.clear();
    for (const b of txt.matchAll(/set\s+publicar\s*=\s*true[^;]*?grupo_jid\s+in\s*\(([^)]*)\)/gi)) for (const m of b[1].matchAll(/'([^']+@g\.us)'/g)) if (!real.has(m[1])) real.set(m[1], desdeArchivo);
  }
  return real;
}
const GRUPOS_REAL = leerGruposReal();
if (!grupos.size) { console.error('No encontre grupos en sql/privado/mayor_*.sql'); process.exit(1); }
const wf = JSON.parse(fs.readFileSync(path.join(raiz, 'workflow_mayor.json'), 'utf8').replace(/^\uFEFF/, ''));
const codigo = n => wf.nodes.find(x => x.name === n).parameters.jsCode;
const CODIGO_ENTENDER = codigo('Entender Mensaje'), CODIGO_HACE = codigo('Hace Falta Publicar?'), CODIGO_DECIDIR = codigo('Decidir Publicacion').replace(/const MODO = '\w+'/, "const MODO = 'real'");
const destinosTabla = [...grupos.values()].filter(g => g.tipo === 'destino');
// El horario de atención sale de horario_jk.js (habitual y eventual), igual que en el bot (21/12).
const horarioDe = new Function(fs.readFileSync(path.join(raiz, 'horario_jk.js'), 'utf8').replace(/^\uFEFF/, '') + '\nreturn horarioDe;')();
const nombreDe = jid => (grupos.get(jid) || {}).nombre || String(jid).slice(0, 8);

function entender(grupo, m) {
  const data = { key: m.key, pushName: m.pushName, message: m.message, messageTimestamp: m.messageTimestamp, contextInfo: m.contextInfo };
  try { const r = new Function('$input', CODIGO_ENTENDER)({ first: () => ({ json: { grupo, data } }) }); return r.length ? r[0].json : null; } catch (e) { return null; }
}
// La hoja de tasas publicada (la misma que lee el bot en "Leer Tasas"): para simular los precios de BINANCE / ZELLE.
// (21/12: desde el 09/12 la dirección en n8n es una fórmula, ={{ "https..." + $now }}: se saca la dirección de adentro; si no, el informe se
// quedaba sin precios.)
const URL_TASAS = (String((wf.nodes.find(x => x.name === 'Leer Tasas') || { parameters: {} }).parameters.url || '').match(/https?:\/\/[^"'\s{}]*?output=csv/) || [''])[0];
let CSV_TASAS = '';
try { if (URL_TASAS) CSV_TASAS = await (await fetch(URL_TASAS, { signal: AbortSignal.timeout(30000) })).text(); } catch (e) { CSV_TASAS = ''; }
// Que habria hecho el bot en modo REAL con este mensaje de un cliente (sin la memoria de Redis: JEP y temporal de Solidario parten de cero).
// "recientes" = las filas de ese grupo de los 30 minutos anteriores (lo que el bot lee en "Retiros Recientes"): con ellas se ven
// los RST repetidos y los pedidos mandados en varios mensajes.
// Lo que el bot leeria en "Formas de Pago Vistas": las cabeceras "NOMBRE / RST" que paso el equipo en los grupos de paises ANTES de
// este mensaje y que tienen la 1ra palabra del nombre del cliente (aqui solo las del periodo del informe; el bot mira 45 dias).
function vistasDelEquipo(fila, ms) {
  const tok = String(fila.cliente_nombre || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().split(/[^a-z0-9]+/).filter(w => w.length >= 3)[0];
  if (!tok || typeof filas === 'undefined') return [];
  return filas.filter(x => x.grupo.tipo === 'destino' && x.ts < ms && x.fila.datos && x.fila.datos.cabecera && x.fila.datos.cabecera.includes(tok))
    .map(x => ({ id: x.rowId || 1, mensaje_id: x.id, datos: x.fila.datos, fecha_mensaje: new Date(x.ts).toISOString() }));
}
// Lo que el bot leeria en "Saldo del Cliente" (la vista saldo_mayor): lo pone la pasada del saldo (seccion SALDO), si no, vacio.
let SALDO_SIM = null;
function simular(grupo, fila, ms, recientes) {
  const real = Date.now; Date.now = () => ms;
  try {
    const $ = nombre => {
      if (nombre === 'Decidir') return { first: () => ({ json: fila }) };
      if (nombre === 'Cuando lo Llama el Bot') return { first: () => ({ json: { grupo, data: {} } }) };
      if (nombre === 'Guardar en Supabase') return { first: () => ({ json: { id: 1 } }) };
      if (nombre === 'Redis Leer Publicacion') return { first: () => ({ json: { pub: null } }) };
      if (nombre === 'Redis Leer Temporal') return { first: () => ({ json: { temporal: null } }) };
      if (nombre === 'Grupos Destino') return { all: () => destinosTabla.map(json => ({ json })) };
      if (nombre === 'Retiros Recientes') return { all: () => (recientes || []).map(json => ({ json })) };
      if (nombre === 'Redis Leer Sin Banco') return { first: () => ({ json: { sinBanco: null } }) };
      if (nombre === 'Leer Tasas') return { first: () => ({ json: { data: CSV_TASAS } }) };
      if (nombre === 'Formas de Pago Vistas') return { all: () => vistasDelEquipo(fila, ms).map(json => ({ json })) };
      if (nombre === 'Saldo del Cliente') return { first: () => ({ json: SALDO_SIM || {} }) };
      throw new Error('nodo inesperado ' + nombre);
    };
    if (!new Function('$', CODIGO_HACE)($).length) return null;
    return new Function('$', CODIGO_DECIDIR)($).map(i => i.json);
  } catch (e) { return [{ etapa: 'error', texto: e.message }]; } finally { Date.now = real; }
}
function clasificar(envios) {
  if (envios === null) return 'sin accion';
  if (!envios.length) return 'nada (charla o datos sueltos)';
  const t = envios.map(e => String(e.texto || ''));
  if (envios.some(e => e.etapa === 'error')) return 'ERROR en el codigo';
  if (t.some(x => /llegó otra vez un/.test(x))) return 'repetido: no se publicaria dos veces (aviso en avisos)';
  if (envios.some(e => e.etapa === 'aviso') && !envios.some(e => e.mapa)) return 'aviso: banco sin grupo';   // (21/12: un retiro publicado puede traer ademas un aviso)
  if (t.some(x => /^🏧 Cobrador/.test(x))) return 'JEP: pedido al cobrador';
  if (t.some(x => /^Te avisamos cuando el cobrador|^Ya avisamos/.test(x))) return 'JEP: pedido al cobrador';
  if (envios.some(e => e.etapa === 'banco')) return envios.some(e => /COBRAR MAÑANA/.test(nombreDe(e.jid))) ? 'se publicaria en COBRAR MAÑANA (fuera de horario)' : 'se publicaria en su banco';
  if (t.some(x => /^¿Sus? retiros? .*Responda sí o no/.test(x))) return envios.some(e => /no dijo el banco, pero 2 códigos/.test(String(e.vista || '')))
    ? 'no dijo el banco pero trae 2 códigos de 4: se le preguntaria si es Guayaquil' : 'banco mal escrito: se le preguntaria si es ese banco';
  if (t.some(x => /^¿Ese mensaje es un RST\?|^¿Su retiro es de .* o de /.test(x))) return 'parece un RST sin banco: se le preguntaria de que banco es';
  if (t.some(x => /^Revisa /.test(x))) return 'se le pediria revisar el largo de un codigo';
  if (t.some(x => /^Faltan /.test(x))) return 'se le pediria un dato que falta';
  if (t.some(x => /texto escrito/.test(x))) return 'foto: se le pediria el texto';
  if (t.some(x => /^Ok, recibido/.test(x))) return 'clave temporal de Solidario';
  return 'otra respuesta';
}

// ---------- 1) bajar los mensajes de cada grupo ----------
const ahora = Date.now(), desde = ahora - HORAS * 3600000;
console.log('Bajando los grupos del mayor (' + grupos.size + ') de las ultimas ' + HORAS + ' horas...');
const porGrupo = new Map();
async function bajarGrupo(g) {
  const recs = [];
  try {
    for (let p = 1; p <= 8; p++) {
      const r = await evo('/chat/findMessages', { where: { key: { remoteJid: g.grupo_jid }, messageTimestamp: { gte: Math.floor(desde / 1000) } }, page: p, offset: 100 });
      const lote = (r.messages && r.messages.records) || [];
      recs.push(...lote);
      if (!lote.length || p >= (r.messages.pages || 1)) break;
    }
  } catch (e) { console.error('  grupo saltado (' + g.nombre + '): ' + e.message); }
  porGrupo.set(g.grupo_jid, recs.filter(m => Number(m.messageTimestamp) * 1000 >= desde).sort((a, b) => a.messageTimestamp - b.messageTimestamp));
}
{ const cola = [...grupos.values()]; await Promise.all(Array.from({ length: 6 }, async () => { while (cola.length) await bajarGrupo(cola.shift()); })); }   // de a 6 a la vez
// lo que salio en el grupo de avisos (vistas previas del ensayo)
let avisos = [];
try {
  const r = await evo('/chat/findMessages', { where: { key: { remoteJid: GRUPO_AVISOS }, messageTimestamp: { gte: Math.floor(desde / 1000) } }, page: 1, offset: 300 });
  // (desde el 08/12 la vista previa de una foto de pago que iria a Captures sale CON la foto: la vista va en el pie)
  avisos = ((r.messages && r.messages.records) || []).map(m => { const x = m.message || {}; return { ts: Number(m.messageTimestamp) * 1000, t: x.conversation || (x.extendedTextMessage || {}).text || (x.imageMessage || {}).caption || '', foto: !!x.imageMessage }; }).filter(x => /^🧪 ENSAYO/.test(x.t))
    .filter(x => x.ts >= desde)                       // Evolution no siempre respeta el filtro de fecha: solo las del periodo (Kelvin, 30/11: "de 24 hrs")
    .sort((a, b) => a.ts - b.ts);
} catch (e) { avisos = null; }

// ---------- 2) analisis ----------
const filas = [];                       // lo que "Entender Mensaje" saco de cada mensaje
let mensajes = 0, ignorados = 0;
const botMsgs = [];                     // lo que mando el propio bot (en REAL): se mide aparte, no es "el equipo"
const reacciones = new Map();           // id del mensaje reaccionado -> [{ ts, emoji }]
for (const g of grupos.values()) {
  for (const m of porGrupo.get(g.grupo_jid) || []) {
    mensajes++;
    const rx = m.message && m.message.reactionMessage;
    if (rx && rx.key && rx.key.id) { const l = reacciones.get(rx.key.id) || []; l.push({ ts: Number(m.messageTimestamp) * 1000, emoji: String(rx.text || '') }); reacciones.set(rx.key.id, l); continue; }
    if (String(m.key.id).startsWith('3EB0') && m.key.fromMe) { botMsgs.push({ grupo: g, m, ts: Number(m.messageTimestamp) * 1000 }); continue; }  // lo que escribio el propio bot (modo REAL, 10/12)
    const f = entender(g, m);
    if (!f) { ignorados++; continue; }
    filas.push({ grupo: g, fila: f, ts: Number(m.messageTimestamp) * 1000, id: m.key.id });
  }
}
const deClientes = filas.filter(x => x.grupo.tipo === 'cliente' && (x.fila.autor_rol === 'cliente' || x.fila.autor_rol === 'operador_extra'));
const retiros = deClientes.filter(x => ((x.fila.datos || {}).registros || []).some(r => r.tipo === 'rst' || r.tipo === 'rct') || (x.fila.datos || {}).pide_texto);
// Lo que el bot leeria en "Retiros Recientes": las filas del mismo grupo de los 30 minutos anteriores.
const filasDeGrupo = new Map();
filas.forEach((x, i) => { x.rowId = i + 1; const l = filasDeGrupo.get(x.grupo.grupo_jid) || []; l.push(x); filasDeGrupo.set(x.grupo.grupo_jid, l); });
// (como el nodo "Retiros Recientes" en vivo: 2 horas desde el 03/12, preguntas incluidas)
const TIPOS_RECIENTES = ['rst', 'rct', 'mixto', 'beneficiario', 'otro', 'captura', 'pregunta'];
const recientesDe = x => (filasDeGrupo.get(x.grupo.grupo_jid) || []).filter(y => y !== x && y.ts <= x.ts && x.ts - y.ts <= 120 * 60000 && TIPOS_RECIENTES.includes(y.fila.tipo))
  .map(y => Object.assign({}, y.fila, { id: y.rowId, estado: 'visto' }));
const simularX = x => simular(x.grupo, x.fila, x.ts, recientesDe(x));
const evaluados = retiros.map(x => ({ x, c: clasificar(simularX(x)) }));
const resultado = contar(evaluados, o => o.c);
// mensajes de clientes que no se entendieron pero parecen un pedido
// (15/12) un abono en efectivo ("te dejé con Dario 203$") SÍ lo entiende el bot, y nuestra CUENTA AUTORIZADA reenviada no es un pedido: no salen aquí
const NO_ENTENDIDOS = deClientes.filter(x => x.fila.tipo === 'otro' && !(x.fila.datos || {}).abono_efectivo && !(x.fila.datos || {}).cuenta_jk &&/\d{4,}|\brst\b|retiro|clave|cuenta|banco|monto|\$|usd/i.test(x.fila.texto) && !retiros.includes(x));
// codigos con el largo que no es
const largos = {};
for (const x of retiros) for (const r of (x.fila.datos.registros || [])) if (r.tipo === 'rst') { const b = String(r.banco); const l = (r.datos.codigos || []).map(c => String(c).length).join('+') || 'sin codigo'; largos[b] = largos[b] || {}; largos[b][l] = (largos[b][l] || 0) + 1; }
// bancos mencionados que no tienen grupo
const bancosSinGrupo = contar(retiros.flatMap(x => (x.fila.datos.registros || []).filter(r => (r.tipo === 'rst' || r.tipo === 'rct') && r.banco && !['pichincha', 'guayaquil', 'produbanco', 'pacifico', 'jep', 'bolivariano', 'solidario', 'austro', 'internacional'].includes(quitar(r.banco)))), r => String(r.banco));
const fueraHorario = retiros.filter(x => !horarioDe(x.ts).abierto).length;
// RST en los grupos de los bancos y si alguien los marco como cobrados
const enBancos = filas.filter(x => x.grupo.tipo === 'destino' && ((x.fila.datos || {}).registros || []).some(r => r.tipo === 'rst'));
// (21/12) y los que publico el PROPIO bot: antes solo se miraban los que pegaba el equipo a mano, que ya son los menos.
const enBancosBot = botMsgs.filter(b => b.grupo.tipo === 'destino' && !/captur|cobrar manana/i.test(quitar(b.grupo.nombre))).map(b => {
  const f = entender(b.grupo, Object.assign({}, b.m, { key: Object.assign({}, b.m.key, { fromMe: false, id: 'BOT' + b.m.key.id }) }));
  return { grupo: b.grupo, fila: f || { datos: {} }, ts: b.ts, id: b.m.key.id, delBot: true };
}).filter(x => /(^|\n)Monto:/.test(String(x.fila.texto || '')) && ((x.fila.datos || {}).registros || []).some(r => r.tipo === 'rst'));
const marcados = enBancos.concat(enBancosBot).map(x => {
  const banco = quitar(((x.fila.datos.registros.find(r => r.tipo === 'rst') || {}).banco) || x.grupo.nombre.replace(/coop /, ''));
  const rs = (reacciones.get(x.id) || []).filter(r => r.emoji);
  const buenas = rs.filter(r => !/[❌✖❎🚫⛔]/u.test(r.emoji)), malas = rs.filter(r => /[❌✖❎🚫⛔]/u.test(r.emoji));
  // manda la ÚLTIMA marca de cada persona (Evolution guarda también las que quitó): ✅ y después ❌ = no cobrado
  const ult = rs.slice().sort((a, b) => a.ts - b.ts).pop();
  const esMala = !!ult && /[❌✖❎🚫⛔]/u.test(ult.emoji);
  return { banco, delBot: !!x.delBot, vigilado: BANCOS_CON_ALERTA.includes(banco), cobrado: buenas.length > 0 && !esMala, conX: esMala, minutos: (buenas.length && !esMala) ? Math.round((Math.min(...buenas.map(r => r.ts)) - x.ts) / 60000) : null, ts: x.ts };
});
// ---------- ¿ACERTO? (pedido de Kelvin, 27/11) ----------
// "Publicado" no es lo mismo que "acertado": si el cliente escribio mal el banco o le falta un dato, preguntarle es lo correcto.
// Se compara lo que haria el bot con lo que paso de verdad: el equipo pega a mano cada RST en el grupo de su banco, y se busca esa
// publicacion por los CODIGOS del retiro (y el monto, si los dos lo traen) en las 8 horas siguientes.
//   publicaria en su banco / en COBRAR MAÑANA -> acierto, salvo que el equipo lo haya pasado a OTRO banco
//   preguntaria si es ese banco (mal escrito, o Guayaquil por los 2 codigos de 4) -> acierto (pregunta por seguridad)
//   pediria un dato, revisar un codigo, de que banco es, o no haria nada -> acierto si el cliente lo volvio a mandar;
//     FALLO si el equipo lo paso tal cual al banco sin que el cliente lo corrigiera (el bot lo habria frenado sin razon)
//   error en el codigo del bot -> FALLO
// Sin rastro del equipo ni reenvio del cliente no hay con que comparar: cuenta como acierto (nadie lo proceso tal cual).
const codsDe = r => ((r && r.datos && Array.isArray(r.datos.codigos)) ? r.datos.codigos : []).map(String);
const rstDe = x => (((x.fila.datos || {}).registros) || []).filter(r => r.tipo === 'rst' || r.tipo === 'rct');
const publicacionDelEquipo = (x, reg) => {
  const cods = codsDe(reg);
  if (!cods.length) return null;
  return enBancos.find(y => y.ts >= x.ts - 60000 && y.ts <= x.ts + 8 * 3600000 && rstDe(y).some(r => codsDe(r).some(c => cods.includes(c))
    && (r.monto_usd == null || reg.monto_usd == null || Number(r.monto_usd) === Number(reg.monto_usd)))) || null;
};
const bancoDeLaPublicacion = y => { const r = rstDe(y).find(r => r.banco); return quitar(r && r.banco); };
const mismoSitio = (pub, reg) => {
  const g = quitar(pub.grupo.nombre);
  if (/cobrar manana/.test(g) && !bancoDeLaPublicacion(pub)) return true;                // en COBRAR MAÑANA sin banco escrito: no hay con que comparar
  return g === quitar((reg.datos || {}).destino_sugerido) || g.includes(quitar(reg.banco)) || bancoDeLaPublicacion(pub) === quitar(reg.banco);
};
const loReenvio = x => retiros.some(y => y !== x && y.grupo.grupo_jid === x.grupo.grupo_jid && y.ts > x.ts && y.ts - x.ts <= 30 * 60000);
const FRENA = /dato que falta|revisar el largo|RST sin banco|pediria el texto|otra respuesta|sin accion|nada \(charla/;
const juicios = evaluados.map(o => {
  const regs = rstDe(o.x), reg = regs[0] || {};
  const pub = regs.map(r => publicacionDelEquipo(o.x, r)).find(Boolean) || null;
  if (/ERROR/.test(o.c)) return { o, ok: false, por: 'error en el código del bot' };
  if (/se publicaria/.test(o.c)) {
    if (pub && reg.banco && !mismoSitio(pub, reg)) return { o, ok: false, por: 'el bot lo mandaba a ' + reg.banco + ' y el equipo lo pasó a ' + pub.grupo.nombre };
    return { o, ok: true, comparado: !!pub };
  }
  if (FRENA.test(o.c)) {
    if (loReenvio(o.x)) return { o, ok: true, comparado: true };
    if (pub) return { o, ok: false, por: o.c.replace(/^se le /, 'el bot le ').replace(/^parece/, 'el bot creía que parece') + ', pero el equipo lo pasó tal cual a ' + pub.grupo.nombre };
    return { o, ok: true, comparado: false };
  }
  return { o, ok: true, comparado: !!pub };
});
// (21/12, Belkis) RST que el bot NI LEYO como retiro (lo tomó por un pedido o por charla) y el equipo pasó a un banco: también es un FALLO.
// Se reconoce porque el mensaje del cliente trae los mismos códigos (y el teléfono, si lo hay) que la publicación del equipo.
const PERDIDOS = deClientes.filter(x => !retiros.includes(x) && x.fila.tipo !== 'captura').map(x => {
  const nums = String(x.fila.texto || '').match(/\d+/g) || [];
  const y = enBancos.find(y => y.ts >= x.ts - 60000 && y.ts <= x.ts + 8 * 3600000 && rstDe(y).some(r => {
    const c = codsDe(r), tel = String((r.datos || {}).telefono || '').slice(-9);
    return c.length > 0 && c.every(k => nums.includes(k)) && (!tel || String(x.fila.texto).replace(/\D/g, '').includes(tel));
  }));
  return y ? { x, y } : null;
}).filter(Boolean);
for (const p of PERDIDOS) juicios.push({ o: { x: p.x, c: 'no lo leyó como retiro' }, ok: false,
  por: 'el bot NO lo leyó como retiro (lo tomó por ' + (p.x.fila.tipo === 'beneficiario' ? 'un pedido' : p.x.fila.tipo) + ') y el equipo lo pasó a ' + p.y.grupo.nombre });
const fallosBot = juicios.filter(j => !j.ok);
// ---------- RST REPETIDOS: ¿por que el cliente manda el mismo codigo otra vez? (Kelvin, 28/11) ----------
// Un repetido = el mismo banco y los mismos codigos que otro RST completo del grupo en 30 min (no se publica dos veces). Se
// compara con el anterior para ver que cambio (monto, telefono, cedula) y si lo mando la misma persona. Ademas, los Guayaquil con
// el codigo 1 igual y el codigo 2 distinto en menos de 3 h (posible correccion del codigo 2: la regla de repetidos no los agarra).
const rstsDe = x => (((x.fila.datos || {}).registros) || []).filter(r => r.tipo === 'rst');
const clave = r => codsDe(r).slice().sort().join(',');
const repetidosInfo = [];
for (const o of evaluados.filter(o => /^repetido/.test(o.c))) {
  const r = rstsDe(o.x)[0]; if (!r) continue;
  const prev = retiros.filter(y => y !== o.x && y.grupo.grupo_jid === o.x.grupo.grupo_jid && y.ts < o.x.ts && o.x.ts - y.ts <= 30 * 60000).reverse()
    .find(y => rstsDe(y).some(q => clave(q) === clave(r) && quitar(q.banco) === quitar(r.banco)));
  const q = prev ? rstsDe(prev).find(q => clave(q) === clave(r)) : null;
  const cambios = [];
  if (q) {
    if (Number(q.monto_usd) !== Number(r.monto_usd)) cambios.push('el monto');
    if ((q.datos || {}).telefono !== (r.datos || {}).telefono) cambios.push('el teléfono');
    if ((q.datos || {}).cedula !== (r.datos || {}).cedula) cambios.push('la cédula');
  }
  repetidosInfo.push({ grupo: o.x.grupo.nombre, banco: r.banco, monto: r.monto_usd, min: prev ? Math.round((o.x.ts - prev.ts) / 60000) : null, cambios,
                       otraPersona: !!prev && prev.fila.autor_numero !== o.x.fila.autor_numero });
}
const posiblesCorrecciones = [];
for (const x of retiros) for (const r of rstsDe(x).filter(r => quitar(r.banco) === 'guayaquil' && codsDe(r).length === 2)) {
  const ant = retiros.filter(y => y !== x && y.grupo.grupo_jid === x.grupo.grupo_jid && y.ts < x.ts && x.ts - y.ts <= 3 * 3600000)
    .find(y => rstsDe(y).some(q => quitar(q.banco) === 'guayaquil' && codsDe(q)[0] === codsDe(r)[0] && codsDe(q)[1] !== codsDe(r)[1]));
  if (ant) posiblesCorrecciones.push({ grupo: x.grupo.nombre, monto: r.monto_usd, min: Math.round((x.ts - ant.ts) / 60000) });
}
const vigilados = marcados.filter(m => m.vigilado);
const tardanzas = vigilados.filter(m => m.cobrado).map(m => m.minutos).filter(n => n >= 0);
const porBanco = {};
for (const m of vigilados) { const b = porBanco[m.banco] = porBanco[m.banco] || { n: 0, cobrados: 0 }; b.n++; if (m.cobrado) b.cobrados++; }
const alertasEnsayo = (avisos || []).filter(a => /la alerta iría/.test(a.t));
// La vista previa de un pedido dice "📦 PEDIDO → iría a..."; las de retiros usan "➡️". Un mensaje con las dos cuenta en las dos.
const previasDePedidos = (avisos || []).filter(a => /📦 PEDIDO/.test(a.t));
const previas = (avisos || []).filter(a => !a.foto && !/la alerta iría/.test(a.t) && (/➡️/.test(a.t) || !/📦 PEDIDO/.test(a.t)));
// ---------- FOTOS DE PAGO -> CAPTURES USDT (Kelvin, 08/12): lo que el bot pasaria vs lo que paso el equipo ----------
// El equipo: la MISMA foto (misma huella, fileSha256) reenviada en Captures. El bot: su vista previa con la foto ("➡️ en Captures USDT")
// que salio en avisos hasta 5 min despues, con el nombre del cliente.
const previasCaptures = (avisos || []).filter(a => /➡️ en Captures USDT/.test(a.t));
const gCapt = [...grupos.values()].find(g => /captur/i.test(g.nombre));
const huellaDe = m => { const s = ((m.message || {}).imageMessage || {}).fileSha256; return !s ? '' : typeof s === 'string' ? s : Buffer.from(Object.values(s)).toString('base64'); };
const enCaptures = new Map();             // huella -> minuto en que el equipo la paso
if (gCapt) for (const m of porGrupo.get(gCapt.grupo_jid) || []) { if (String(m.key.id).startsWith('3EB0') && m.key.fromMe) continue; const h = huellaDe(m); if (h && !enCaptures.has(h)) enCaptures.set(h, Number(m.messageTimestamp) * 1000); }
// (15/12) Solo fotos de verdad (con huella): el "álbum" de WhatsApp manda un mensaje extra sin foto que se contaba como otra foto
// (la de Yexy 14:01 salió como "el bot sí y el equipo no", y el equipo sí la había pasado).
// (21/12, Kelvin) Lo que el bot subió DE VERDAD a Captures (en real ya no salen vistas previas): la misma huella, o el nombre del
// cliente en el pie hasta 5 min después de su foto. Cada foto del bot cuenta una sola vez.
const subidasBot = botMsgs.filter(b => /captur/i.test(b.grupo.nombre) && (b.m.message || {}).imageMessage).map(b => ({ ts: Number(b.m.messageTimestamp) * 1000, h: huellaDe(b.m), pie: quitar(b.m.message.imageMessage.caption || ''), usada: false }));
const subioElBot = (h, nom, ts) => {
  const s = subidasBot.find(s => !s.usada && h && s.h === h) || subidasBot.find(s => !s.usada && nom && s.pie.trim() === nom.trim() && s.ts >= ts - 60000 && s.ts - ts <= 5 * 60000);
  if (s) s.usada = true;
  return !!s;
};
const fotosCli = deClientes.filter(x => x.fila.tipo === 'captura' && !((x.fila.datos || {}).registros || []).length && (x.fila.datos || {}).foto_sha).map(x => {
  const h = String((x.fila.datos || {}).foto_sha || '');
  const tEq = h ? enCaptures.get(h) : undefined;
  const nom = quitar(x.fila.cliente_nombre || '');
  const real = subioElBot(h, nom, x.ts);
  const bot = real || previasCaptures.some(a => a.ts >= x.ts - 60000 && a.ts - x.ts <= 5 * 60000 && quitar(a.t).includes(nom));
  return { x, equipo: tEq !== undefined, minEq: tEq !== undefined ? Math.round((tEq - x.ts) / 60000) : null, bot, real };
});
// (15/12) un ÁLBUM llega como 2 mensajes en el mismo minuto: si uno ya lo pasó el equipo, el otro (que solo "pasaría el bot") es el mismo envío
const delAlbum = f => !f.equipo && fotosCli.some(g => g !== f && g.equipo && g.x.grupo.grupo_jid === f.x.grupo.grupo_jid && Math.abs(g.x.ts - f.x.ts) <= 60000);
const fotosPago = fotosCli.filter(f => (f.equipo || f.bot) && !delAlbum(f));

// ---------- PEDIDOS A PAISES (beneficiario): como los lee el bot (pedido de Kelvin, 26/11) ----------
// Un pedido = la cuenta a la que hay que pagarle al cliente (Venezuela, Banesco, Colombia, Peru, Binance...). Hoy los pasa
// la operadora a mano al grupo del pais: el NOMBRE del cliente en el primer renglon y debajo sus datos. El bot solo hace
// una vista previa en avisos. Aqui se mide que tan bien los lee y se compara con lo que el equipo paso de verdad.
const regsDe = x => ((x.fila.datos || {}).registros || []);
const conPedido = deClientes.filter(x => regsDe(x).some(r => r.tipo === 'beneficiario'));
const pedidosRegs = conPedido.flatMap(x => regsDe(x).filter(r => r.tipo === 'beneficiario').map(r => ({ x, r })));
const destinoDe = r => (r.datos && r.datos.destino_sugerido) || '';
const sinMontoP = o => [o.r.monto_usd, o.r.monto_local, o.r.datos && o.r.datos.monto_sin_moneda].every(v => v === null || v === undefined);
const pedidosPorDestino = contar(pedidosRegs, o => destinoDe(o.r) || (o.r.pais ? o.r.pais + ' (sin grupo)' : 'SIN PAÍS'));
// Pedidos mandados en VARIOS mensajes (27/11): la cuenta en uno y el monto en otro. El bot los junta si son del mismo cliente
// con menos de 3 minutos entre uno y otro; aqui se simula igual (con las filas recientes del grupo).
const conPieza = deClientes.filter(x => (x.fila.datos || {}).pieza);
const previasPedido = conPedido.concat(conPieza).sort((a, b) => a.ts - b.ts)
  .map(x => ({ x, t: ((simularX(x) || []).find(e => /📦 PEDIDO/.test(String(e.texto || ''))) || {}).texto || '' })).filter(o => o.t);
const juntados = previasPedido.filter(o => /junté \d mensajes/.test(o.t));
const mismoClienteCerca = (a, b) => a.grupo.grupo_jid === b.grupo.grupo_jid && a.fila.autor_numero === b.fila.autor_numero && b.ts >= a.ts && b.ts - a.ts <= 10 * 60000;
// los mensajes que terminaron dentro de un pedido juntado (para no contarlos como "no leidos" ni "sin monto")
const enJunta = new Set();
for (const j of juntados) for (const y of conPedido.concat(conPieza)) if (mismoClienteCerca(y, j.x)) enJunta.add(y);
const sinMontoFinal = pedidosRegs.filter(sinMontoP).filter(o => !enJunta.has(o.x)).length;
const previasSimuladas = juntados.slice(0, 1).concat(previasPedido.filter(o => !juntados.includes(o))).map(o => o.t);
const GRUPOS_PAIS = ['venezuela', 'banesco', 'colombia', 'peru', 'brasil', 'chile', 'argentina', 'mexico', 'ecuador', 'panama', 'cuba', 'paraguay', 'zelle', 'binance', 'euro'];
const tokens = s => quitar(s).split(/[^a-z0-9ñ]+/).filter(w => w.length >= 2);
const clientesG = [...grupos.values()].filter(g => g.tipo === 'cliente').map(g => ({ g, toks: tokens(g.nombre.replace(/pedidos?|\bjk\b|kelvin/gi, ' ')) }));
// "LINDA OM" -> el grupo "Linda Omaña PEDIDOS JK"; si hay dos grupos posibles, no se adivina.
const grupoDelNombre = cab => { const t = tokens(cab); if (!t.length) return null; const c = clientesG.filter(o => t.every(w => o.toks.some(k => k.startsWith(w)))); return c.length === 1 ? c[0].g : null; };
const textoMsg = m => { const x = m.message || {}; return x.conversation || (x.extendedTextMessage || {}).text || (x.imageMessage || {}).caption || ''; };
const pasados = [];
// Solo los que el equipo paso en la SEGUNDA mitad del periodo (hasta 12 h): el equipo pasa el pedido horas despues de que
// el cliente lo manda (al llegar el pago), y si el cliente lo mando antes del periodo el informe no lo tiene y saldria
// como "no lo leyo" sin serlo.
const HORAS_COMPARA = Math.min(12, HORAS / 2);
const desdeComparar = desde + (HORAS - HORAS_COMPARA) * 3600000;
for (const g of destinosTabla.filter(g => GRUPOS_PAIS.includes(quitar(g.nombre)))) {
  for (const m of porGrupo.get(g.grupo_jid) || []) {
    const lineas = textoMsg(m).split('\n').map(s => s.trim()).filter(Boolean);
    if (lineas.length < 3 || /\d/.test(lineas[0]) || lineas[0].split(/\s+/).length > 4) continue;
    const gc = grupoDelNombre(lineas[0]);
    if (!gc) continue;
    const ts = Number(m.messageTimestamp) * 1000;
    if (ts < desdeComparar) continue;
    const delCliente = pedidosRegs.filter(o => o.x.grupo.grupo_jid === gc.grupo_jid && o.x.ts <= ts && o.x.ts >= ts - 24 * 3600000);
    const mismo = delCliente.some(o => quitar(destinoDe(o.r)) === quitar(g.nombre));
    // la 2da linea (como paga) que escribio la operadora vs la que habria puesto el bot en el pedido mas reciente del cliente (27/11)
    const l2 = quitar(lineas[1]).replace(/[^a-z ]/g, ' ').trim();
    const formaEquipo = /^(rst|est)$/.test(l2) ? 'RST' : /^(x |por )?(cuenta|transferencia|deposito)$/.test(l2) ? 'CUENTA' : '';
    let formaBot = null;
    const ultimo = delCliente.length ? delCliente[delCliente.length - 1].x : null;
    if (formaEquipo && ultimo) {
      const t = ((simularX(ultimo) || []).find(e => /📦 PEDIDO/.test(String(e.texto || ''))) || {}).texto || '';
      formaBot = (t.match(/\n(RST|CUENTA)\n/) || t.match(/Paga con (RST|CUENTA)/) || [])[1] || '';
    }
    pasados.push({ pais: g.nombre, cliente: gc.nombre, resultado: mismo ? 'igual' : (delCliente.length ? 'otro grupo' : 'no lo leyó'),
                   botDijo: [...new Set(delCliente.map(o => destinoDe(o.r) || 'sin país'))].join(', '), texto: lineas.slice(1).join('\n'),
                   formaEquipo, formaBot, forma: formaBot === null ? '' : (formaBot === '' ? 'el bot no sabía' : (formaBot === formaEquipo ? 'igual' : 'distinta')) });
  }
}
// mensajes de clientes que parecen un pedido (cuenta, billetera, Nequi...) y el bot no saco ningun registro
const PEDIDO_NO_LEIDO = deClientes.filter(x => !regsDe(x).length && x.fila.tipo !== 'captura' && !NO_ENTENDIDOS.includes(x)
  && /\d{8,}|nequi|yape|\bpix\b|binance|usdt|trc20|pago movil|bancolombia|banesco|@[a-z0-9.-]+\.[a-z]{2,}/i.test(x.fila.texto));

// ---------- SALDO DEL DIA (Parte B, 27/11): pago + pedidos / pedidos + pago, simulado EN ORDEN ----------
// Se pasa por los mensajes de los clientes en el orden en que llegaron, dandole al bot los movimientos del dia que ya iba
// anotando (como haria la vista saldo_mayor). OJO: aqui NO se leen las fotos de pago (eso lo hace la IA en vivo): los clientes
// que pagan por cuenta (con foto) van a salir con pedidos "esperando su pago" de mas.
const saldoSim = { pedidos: 0, pagadosAlLlegar: 0, esperaron: 0, liberados: 0, pagosRst: 0, fotos: 0 };
const quedan = new Map();                 // grupo -> pedidos que al final del periodo seguian esperando
{
  const movs = new Map();                 // grupo|dia -> movimientos
  for (const x of deClientes.slice().sort((a, b) => a.ts - b.ts)) {
    if (x.fila.tipo === 'captura' && !regsDe(x).length) { saldoSim.fotos++; continue; }
    const k = x.grupo.grupo_jid + '|' + dia(x.ts);
    const hoy = movs.get(k) || [];
    SALDO_SIM = { grupo_jid: x.grupo.grupo_jid, saldo_corrido: 0, hoy: hoy.slice() };
    const out = simular(x.grupo, x.fila, x.ts, recientesDe(x)) || [];
    SALDO_SIM = null;
    const nuevos = out.flatMap(e => e.movimientos || []);
    const texto = out.map(e => String(e.texto || '')).join('\n');
    saldoSim.pedidos += nuevos.filter(m => m.tipo === 'pedido').length;
    saldoSim.pagosRst += nuevos.filter(m => m.tipo === 'pago').length;
    saldoSim.pagadosAlLlegar += (texto.match(/✅ Pedido pagado/g) || []).length;
    saldoSim.esperaron += (texto.match(/⏳ Pedido esperando su pago/g) || []).length;
    const lib = (texto.match(/✅ Con este pago ya pasarían: ([^\n]*)/) || [])[1];
    if (lib) saldoSim.liberados += lib.split('; ').length;
    movs.set(k, hoy.concat(nuevos.map((m, i) => Object.assign({ id: i + 1 }, m))));
  }
  // los que siguen esperando al final: pedidos del dia que no alcanzan a cubrirse con lo pagado
  for (const [k, l] of movs) {
    const pagos = l.filter(m => m.tipo !== 'pedido').reduce((a, m) => a + Number(m.monto_usd), 0);
    let acum = 0, n = 0;
    for (const m of l.filter(m => m.tipo === 'pedido')) { acum += Number(m.monto_usd); if (acum > pagos + 1) n++; }
    if (n) quedan.set(k.split('|')[0], (quedan.get(k.split('|')[0]) || 0) + n);
  }
}

// ---------- 3) errores de n8n ----------
let errores = null;
try {
  const cfg = fs.readFileSync(path.join(os.homedir(), '.claude.json'), 'utf8');
  const url = (cfg.match(/"N8N_API_URL"\s*:\s*"([^"]+)"/) || [])[1], key = (cfg.match(/"N8N_API_KEY"\s*:\s*"([^"]+)"/) || [])[1];
  if (url && key) {
    const base = url.replace(/\/$/, '') + (/\/api\/v1$/.test(url) ? '' : '/api/v1');
    errores = [];
    for (const [nombre, id] of Object.entries(WORKFLOWS)) {
      const r = await fetch(base + '/executions?workflowId=' + id + '&status=error&limit=50', { headers: { 'X-N8N-API-KEY': key }, signal: AbortSignal.timeout(30000) });
      if (r.ok) for (const e of ((await r.json()).data || [])) if (Date.parse(e.startedAt) >= desde) errores.push({ nombre, id: e.id, cuando: dia(Date.parse(e.startedAt)) + ' ' + hhmm(Date.parse(e.startedAt)) });
    }
  }
} catch (e) { errores = null; }

// ---------- MODO REAL (10/12): lo que publico el bot de verdad y si la operadora tambien lo paso a mano (doble) ----------
const esStk = m => !!(m.message && m.message.stickerMessage);
const botEnBancos = botMsgs.filter(b => b.grupo.tipo === 'destino' && !/captur/i.test(b.grupo.nombre)).map(b => {
  // (el lector ignora lo que manda el propio bot: se lee como si lo hubiera escrito otro)
  const f = entender(b.grupo, Object.assign({}, b.m, { key: Object.assign({}, b.m.key, { fromMe: false, id: "BOT" + b.m.key.id }) })); const regs = (((f || {}).datos || {}).registros || []).filter(r => r.tipo === 'rst' || r.tipo === 'rct');
  return Object.assign(b, { regs, cods: regs.flatMap(r => codsDe(r)) });
}).filter(b => b.regs.length);
const botEnCaptures = botMsgs.filter(b => /captur/i.test(b.grupo.nombre));
const botAClientes = botMsgs.filter(b => b.grupo.tipo === 'cliente');
// doble = el equipo paso a mano un RST con los mismos codigos, 8 h antes o despues de la publicacion del bot
// (15/12) en el MISMO grupo de banco: un código de 4 dígitos igual en otro banco es casualidad (Guayaquil de Oriana vs un Pichincha de la operadora)
const dobles = botEnBancos.filter(b => b.cods.length && enBancos.some(y => y.grupo.grupo_jid === b.grupo.grupo_jid && Math.abs(y.ts - b.ts) <= 8 * 3600000 && rstDe(y).some(r => codsDe(r).some(c => b.cods.includes(c)))));
// RST de clientes en grupos REAL: ¿los publico el bot? (si solo los paso el equipo, el bot no lo hizo)
const retirosReal = retiros.filter(x => GRUPOS_REAL.has(x.grupo.grupo_jid) && x.ts >= GRUPOS_REAL.get(x.grupo.grupo_jid));
// (15/12) "Retira con tarjeta" no trae códigos: se reconoce por la publicación del bot en un banco, en 30 min, con el nombre del
// cliente, "tarjeta" y el mismo monto (Julio E ×2 y Fermín salían como "no publicados" y el bot sí los había publicado).
const txtBot = b => { const x = b.m.message || {}; return String(x.conversation || (x.extendedTextMessage || {}).text || ''); };
const porTarjeta = x => { const nom = quitar(x.fila.cliente_nombre || '').split(' ')[0]; const montos = rstDe(x).map(r => Number(r.monto_usd)).filter(n => n > 0);
  return !!nom && montos.length > 0 && botMsgs.some(b => b.grupo.tipo === 'destino' && b.ts >= x.ts - 60000 && b.ts - x.ts <= 30 * 60000
    && /tarjeta/.test(quitar(txtBot(b))) && quitar(txtBot(b)).includes(nom) && montos.some(n => new RegExp('(?<!\\d)' + n + '(?:[.,]0+)?\\s*\\$').test(txtBot(b)))); };
const realPorBot = retirosReal.filter(x => { const cods = rstDe(x).flatMap(r => codsDe(r)); return cods.length ? botEnBancos.some(b => b.ts >= x.ts - 60000 && b.ts - x.ts <= 8 * 3600000 && b.cods.some(c => cods.includes(c))) : porTarjeta(x); });
const realSoloEquipo = retirosReal.filter(x => !realPorBot.includes(x) && rstDe(x).some(r => publicacionDelEquipo(x, r)));

// ---------- 4) el informe ----------
const L = [];
L.push('# Revisión del MAYOR — ' + dia(ahora) + ' ' + hhmm(ahora) + ' (últimas ' + HORAS + ' h)');
L.push('');
L.push('> Informe PRIVADO (no se sube a GitHub). Solo informa: no cambia nada del bot. Casi todo es "qué habría hecho el bot en modo REAL" (simulado); lo que hizo de verdad en los grupos en REAL está en "Modo REAL".');
L.push('');
L.push('## Resumen');
L.push('- Grupos del mayor que el informe mira: **' + grupos.size + '** (' + [...grupos.values()].filter(g => g.tipo === 'cliente').length + ' de clientes, ' + destinosTabla.length + ' de destino). Con mensajes en el período: **' + [...porGrupo.values()].filter(l => l.length).length + '**');
L.push('- Mensajes: **' + mensajes + '** (' + ignorados + ' ignorados por el lector: stickers, reacciones sueltas...). Mensajes de clientes / su operador: **' + deClientes.length + '**');
L.push('- Retiros (RST/RCT/fotos de retiro) escritos por clientes: **' + retiros.length + '**; fuera de horario: **' + fueraHorario + '**'
  + (retiros.length ? ' · el bot habría ACERTADO en **' + (juicios.length - fallosBot.length) + ' de ' + juicios.length + ' (' + pct(juicios.length - fallosBot.length, juicios.length) + ')**' : ''));
L.push('- Errores en los 3 workflows del mayor (n8n): ' + (errores === null ? '(no se pudo consultar)' : '**' + errores.length + '**' + (errores.length ? ' (' + errores.map(e => e.nombre.replace('Mayor: ', '') + ' #' + e.id + ' ' + e.cuando).join(', ') + ')' : '')));
L.push('- Pedidos a países (cuentas de beneficiario) escritos por clientes: **' + pedidosRegs.length + '** cuentas en ' + conPedido.length + ' mensajes');
L.push('- Vistas previas de ENSAYO que salieron en el grupo de avisos: **' + (avisos === null ? '(no se pudo leer)' : previas.length + ' de retiros + ' + previasDePedidos.length + ' de pedidos + ' + previasCaptures.length + ' de fotos de pago + ' + alertasEnsayo.length + ' de alertas') + '**');
L.push('');
L.push('## Modo REAL: lo que hizo el bot de verdad');
if (!GRUPOS_REAL.size) L.push('- (no encontré sql/privado/mayor_real_*.sql: no sé qué grupos están en real)');
else {
  L.push('- Grupos de clientes en REAL: **' + GRUPOS_REAL.size + '** (' + [...GRUPOS_REAL].map(([j, t]) => nombreDe(j) + (t > desde ? ' desde las ' + hhmm(t) : '')).join(', ') + ')');
  L.push('- RST/RCT de clientes en esos grupos (desde que están en real): **' + retirosReal.length + '** → los publicó el bot: **' + realPorBot.length + '** · solo los pasó el equipo (el bot no): **' + realSoloEquipo.length + '**'
    + (realSoloEquipo.length ? ' (' + realSoloEquipo.map(x => x.grupo.nombre + ' ' + hhmm(x.ts)).join(', ') + ')' : ''));
  L.push('- Publicaciones del bot en grupos de bancos: **' + botEnBancos.length + '** · también pasadas a mano por el equipo (DOBLES): **' + dobles.length + '**'
    + (dobles.length ? ' (' + dobles.map(b => b.grupo.nombre + ' ' + hhmm(b.ts)).join(', ') + ')' : ''));
  L.push('- Del bot a los clientes: **' + botAClientes.filter(b => esStk(b.m)).length + '** stickers y **' + botAClientes.filter(b => !esStk(b.m)).length + '** mensajes · a Captures USDT: **' + botEnCaptures.length + '**');
}
L.push('');
L.push('## Pedidos a países: qué tan bien los lee el bot');
if (!pedidosRegs.length) L.push('- (ningún pedido en el período)');
else {
  const n = pedidosRegs.length;
  L.push('- Con país: **' + pedidosRegs.filter(o => o.r.pais).length + '** de ' + n + ' (' + pct(pedidosRegs.filter(o => o.r.pais).length, n) + ') · con grupo al que pasarlo: **' + pedidosRegs.filter(o => destinoDe(o.r)).length + '** · sin monto: **' + pedidosRegs.filter(sinMontoP).length + '**'
    + ' → juntando los mensajes del mismo cliente quedan sin monto: **' + sinMontoFinal + '**');
  L.push('- Pedidos que el bot armó juntando 2 o 3 mensajes (la cuenta en uno y el monto en otro): **' + juntados.length + '**');
  L.push('- A qué grupo iría cada uno: ' + top(pedidosPorDestino, 20).map(([k, v]) => k + ' ×' + v).join(' · '));
}
const cmp = contar(pasados, p => p.resultado);
L.push('- Comparado con lo que **el equipo pasó a mano** a los grupos de países en las últimas ' + HORAS_COMPARA + ' h (nombre del cliente arriba): **' + pasados.length + '** reconocidos → igual que el bot: **' + (cmp['igual'] || 0) + '** · el bot lo mandaba a otro grupo: **' + (cmp['otro grupo'] || 0) + '** · el bot no lo leyó: **' + (cmp['no lo leyó'] || 0) + '**');
L.push('  ("no lo leyó" también puede ser un pedido mandado en foto, por audio, en varios mensajes o antes del período.)');
{
  const conForma = pasados.filter(p => p.forma);
  const cf = contar(conForma, p => p.forma);
  L.push('- **2da línea (RST o CUENTA)** comparada con la que escribió la operadora: **' + conForma.length + '** → igual: **' + (cf['igual'] || 0) + '** · distinta: **' + (cf['distinta'] || 0) + '** · el bot no sabía: **' + (cf['el bot no sabía'] || 0) + '**');
  for (const p of conForma.filter(p => p.forma === 'distinta').slice(0, 8)) L.push('  - ❌ [' + p.pais + ' ← ' + p.cliente.replace(/PEDIDOS?( JK)?/i, '').trim().slice(0, 18) + '] la operadora puso ' + p.formaEquipo + ', el bot ' + p.formaBot);
}
const difs = pasados.filter(p => p.resultado !== 'igual');
if (difs.length) {
  L.push('');
  L.push('### Diferencias con el equipo (datos tapados)');
  for (const p of difs.slice(0, 20)) L.push('- [' + p.pais + ' ← ' + p.cliente.replace(/PEDIDOS?( JK)?/i, '').trim().slice(0, 18) + '] ' + (p.resultado === 'otro grupo' ? 'el bot decía ' + p.botDijo : 'el bot no lo leyó') + ' · ' + tapar(p.texto));
}
L.push('');
L.push('### Mensajes de clientes que parecen un pedido y el bot no leyó (datos tapados)');
const vistosP = new Set();
for (const x of PEDIDO_NO_LEIDO.filter(x => !enJunta.has(x))) { const t = tapar(x.fila.texto); if (vistosP.has(t)) continue; vistosP.add(t); if (vistosP.size <= 15) L.push('- [' + x.grupo.nombre.replace(/PEDIDOS?( JK)?/i, '').trim().slice(0, 14) + '] (' + x.fila.tipo + ') ' + t); }
if (!vistosP.size) L.push('- (ninguno)');
L.push('');
L.push('### Cómo se ve la vista previa de un pedido (3 ejemplos, datos tapados)');
if (!previasSimuladas.length) L.push('- (ninguna)');
for (const t of previasSimuladas.slice(0, 3)) L.push('- ' + tapar(t));
L.push('');
L.push('## Fotos de pago → Captures USDT (el bot vs el equipo)');
if (!gCapt) L.push('- (el grupo Captures USDT no está en sql/privado: no se puede comparar)');
else if (!fotosPago.length) L.push('- (ninguna foto de pago de clientes pasada a Captures en el período)');
else {
  const ambos = fotosPago.filter(f => f.equipo && f.bot), soloEq = fotosPago.filter(f => f.equipo && !f.bot), soloBot = fotosPago.filter(f => !f.equipo && f.bot);
  const minutos = fotosPago.filter(f => f.equipo).map(f => f.minEq).filter(n => n >= 0);
  L.push('- Fotos de pago de clientes: **' + fotosPago.length + '** → el equipo las pasó: **' + fotosPago.filter(f => f.equipo).length + '**' + (minutos.length ? ' (tardó mediana **' + mediana(minutos) + ' min**, la más lenta ' + Math.max(0, ...minutos) + ' min)' : '')
    + ' · el bot: **' + fotosPago.filter(f => f.bot).length + '** (subidas de verdad: **' + fotosPago.filter(f => f.real).length + '**) · coinciden: **' + ambos.length + '**');
  for (const f of soloEq.slice(0, 10)) L.push('  - ⚠️ [' + f.x.grupo.nombre.replace(/PEDIDOS?( JK)?/i, '').trim().slice(0, 20) + ' ' + hhmm(f.x.ts) + '] el equipo la pasó y el bot NO (¿la IA la leyó como otra cosa?)');
  for (const f of soloBot.slice(0, 10)) L.push('  - ' + (f.real ? '✅' : '❓') + ' [' + f.x.grupo.nombre.replace(/PEDIDOS?( JK)?/i, '').trim().slice(0, 20) + ' ' + hhmm(f.x.ts) + '] ' + (f.real ? 'la subió el bot (el equipo no tuvo que pasarla)' : 'el bot la habría pasado y el equipo NO (¿no era un pago, o se les pasó?)'));
  L.push('  (las fotos de antes de que el bot empezara a proponerlas, el 08/12, salen como "el bot NO")');
}
L.push('');
L.push('## Saldo de los clientes: ¿el pedido ya estaba pagado? (simulado en orden; sin leer las fotos)');
L.push('- Pedidos anotados: **' + saldoSim.pedidos + '** → ya pagados al llegar: **' + saldoSim.pagadosAlLlegar + '** · esperando su pago al llegar: **' + saldoSim.esperaron
  + '** · después los liberó un pago: **' + saldoSim.liberados + '** · siguen esperando al final: **' + [...quedan.values()].reduce((a, b) => a + b, 0) + '** (en ' + quedan.size + ' clientes)');
L.push('- Pagos con RST anotados: **' + saldoSim.pagosRst + '** · fotos de clientes: **' + saldoSim.fotos + '** (aquí NO se leen; en vivo las lee la IA, así que los que pagan por cuenta salen con pedidos esperando de más)');
for (const [g, k] of [...quedan.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8)) L.push('  - ' + nombreDe(g).replace(/PEDIDOS?( JK)?/i, '').trim().slice(0, 22) + ': ' + k + ' pedido(s) sin cubrir al final');
L.push('');
L.push('## Qué habría hecho el bot con cada retiro de un cliente');
if (!retiros.length) L.push('- (ningún retiro en el período)');
else {
  L.push('- **Aciertos: ' + (juicios.length - fallosBot.length) + ' de ' + juicios.length + ' (' + pct(juicios.length - fallosBot.length, juicios.length) + ')** · fallos: **' + fallosBot.length + '**'
    + ' · comparados con lo que hizo el equipo o con el reenvío del cliente: ' + juicios.filter(j => j.comparado || !j.ok).length);
  L.push('  (acierto = hizo lo correcto: publicarlo en el banco correcto, o preguntar / pedir algo que de verdad estaba mal o faltaba. Fallo = el equipo lo pasó distinto o tal cual.)');
  for (const j of fallosBot.slice(0, 15)) L.push('  - ❌ [' + j.o.x.grupo.nombre.replace(/PEDIDOS?( JK)?/i, '').trim().slice(0, 14) + '] ' + j.por + ' · ' + tapar(j.o.x.fila.texto));
  L.push('- Detalle:');
}
for (const [k, n] of top(resultado, 15)) L.push('  - ' + k + ': **' + n + '** (' + pct(n, retiros.length) + ')');
L.push('- **RST repetidos** (el mismo código otra vez en 30 min: no se publicarían dos veces): **' + repetidosInfo.length + '**');
for (const r of repetidosInfo.slice(0, 10)) L.push('  - [' + r.grupo.replace(/PEDIDOS?( JK)?/i, '').trim().slice(0, 18) + '] ' + r.banco + ' ' + (r.monto == null ? '' : r.monto + '$ ') + (r.min === null ? '' : 'a los ' + r.min + ' min')
  + ': ' + (r.cambios.length ? 'cambió ' + r.cambios.join(' y ') + ' (¿una corrección?)' : 'igualito (lo mandó dos veces)') + (r.otraPersona ? '; lo mandó OTRA persona del grupo' : ''));
L.push('- **Guayaquil con el código 1 igual y el 2 distinto** en menos de 3 h (¿corrigió el código 2?; la regla de repetidos no los agarra): **' + posiblesCorrecciones.length + '**');
for (const r of posiblesCorrecciones.slice(0, 8)) L.push('  - [' + r.grupo.replace(/PEDIDOS?( JK)?/i, '').trim().slice(0, 18) + '] ' + (r.monto == null ? '' : r.monto + '$ ') + 'a los ' + r.min + ' min');
L.push('');
L.push('## Largo de los códigos que mandaron los clientes (por banco)');
if (!Object.keys(largos).length) L.push('- (ningún RST)');
for (const [b, l] of Object.entries(largos)) L.push('- ' + b + ': ' + Object.entries(l).map(([k, n]) => k + ' dígitos ×' + n).join(', ').replace(/ dígitos ×(\d+)$/, ' ×$1').replace('sin codigo dígitos', 'sin código'));
L.push('  (reglas del manual: Pichincha 4 · Produbanco 6 · Guayaquil 4+4 · Pacífico 6 · Solidario 6 · Bolivariano 6 u 8 · JEP 6 + clave 4)');
L.push('');
L.push('## ¿Los cobradores marcan los RST? (para saber si las alertas serán útiles)');
if (!vigilados.length) L.push('- (ningún RST de bancos vigilados en el período)');
else {
  L.push('- RST en grupos de bancos con alerta: **' + vigilados.length + '** (' + vigilados.filter(m => m.delBot).length + ' publicados por el bot, ' + vigilados.filter(m => !m.delBot).length + ' por el equipo); con una reacción de cobrado: **' + vigilados.filter(m => m.cobrado).length + '** (' + pct(vigilados.filter(m => m.cobrado).length, vigilados.length) + '); con ❌: ' + vigilados.filter(m => m.conX).length);
  L.push('- Tiempo hasta la reacción de cobrado: mediana **' + (mediana(tardanzas) === null ? '-' : mediana(tardanzas) + ' min') + '**, el 90% antes de **' + (p90(tardanzas) === null ? '-' : p90(tardanzas) + ' min') + '**');
  for (const [b, v] of Object.entries(porBanco)) L.push('  - ' + b + ': ' + v.cobrados + ' de ' + v.n + ' con reacción');
  L.push('- Alertas de ensayo que salieron en avisos: **' + alertasEnsayo.length + '** (si los cobradores casi nunca reaccionan, serán muchas)');
}
L.push('');
L.push('## Mensajes de clientes que el bot NO entendió y parecen un pedido (datos tapados)');
const vistos = new Set();
for (const x of NO_ENTENDIDOS.filter(x => !enJunta.has(x))) { const t = tapar(x.fila.texto); if (vistos.has(t)) continue; vistos.add(t); if (vistos.size <= 25) L.push('- [' + x.grupo.nombre.replace(/PEDIDOS?( JK)?/i, '').trim().slice(0, 14) + '] ' + t); }
if (!vistos.size) L.push('- (ninguno)');
L.push('');
L.push('## Bancos que piden los clientes y no tienen grupo');
const sg = Object.entries(bancosSinGrupo);
if (!sg.length) L.push('- (ninguno)');
for (const [b, n] of sg) L.push('- ' + b + ' ×' + n);
L.push('');
L.push('## Últimas vistas previas del ensayo en avisos (códigos ya tapados por el bot)');
if (avisos === null || !previas.length) L.push('- (ninguna)');
for (const a of previas.slice(-12)) L.push('- ' + hhmm(a.ts) + ' ' + limpio(a.t, 260));
L.push('');
const carpeta = path.join(raiz, 'Entrenamiento para el bot', 'informes');
fs.mkdirSync(carpeta, { recursive: true });
const salida = path.join(carpeta, dia(ahora) + '_mayor.md');
fs.writeFileSync(salida, L.join('\n'), 'utf8');
console.log('Informe listo: ' + path.relative(raiz, salida) + '  (' + mensajes + ' mensajes, ' + retiros.length + ' retiros de clientes, ' + (errores === null ? 'errores sin consultar' : errores.length + ' errores de n8n') + ')');
