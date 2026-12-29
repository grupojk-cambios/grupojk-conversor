// 28/12 (Kelvin): Carolina le pone un emoji a la cuenta que le paso el bot y esa misma cuenta sale a VENTAS MAYOR; solo la X = no sirve, y pasa a la que sigue en la hoja.
// Datos INVENTADOS (el telefono de Carolina se cambia por uno de mentira). Correr con:  node test_cuenta_ventas.mjs
import { readFileSync } from 'fs';
// Las fechas de aqui van del 28/12 al 11/1 como si se trabajara todos los dias; los dias cerrados se prueban en test_cuentas_dias_cerrados.mjs
const leer = f => JSON.parse(readFileSync(f, 'utf8').replace(/^\uFEFF/, '').replace(/const CIERRES_JK = \[[^\]]*\];/g, 'const CIERRES_JK = [];').replace(/((?:'|\\u0027)20\d\d-\d\d-\d\d(?:'|\\u0027)): null/g, '$1: [9, 18]'));
const OP = leer('workflow_operadoras.json'), IA = leer('workflow_ia_atencion.json'), BOT = leer('workflow_bot_whatsapp_v12.json');
const REGLAS = readFileSync('cuenta_ventas_mayor.js', 'utf8').replace(/\r/g, '').trimEnd();
const JID = '593990000001@s.whatsapp.net', OTRO = '593990000002@s.whatsapp.net', VENTAS = '120363291497664389@g.us', AVISOS = '120363413942097019@g.us';
const { huella, real, cual, esX } = new Function(REGLAS + '\nreturn { huella: huellaJK, real: HUELLA_CAROLINA, cual: cualCuentaJK, esX: esXJK };')();
const deMentira = js => js.split(real).join(huella('593990000001'));
const nodo = (w, n) => { const x = w.nodes.find(y => y.name === n); if (!x) throw new Error('no existe ' + n); return x; };
const js = (w, n) => deMentira(nodo(w, n).parameters.jsCode);
let f = 0; const chk = (c, t, d = '') => { if (!c) f++; console.log('  ' + (c ? 'OK   ' : 'FALLO') + ' ' + t + (c ? '' : ' -> ' + d)); };
const ev = (expr, $, $json) => !String(expr).startsWith('=') ? expr : new Function('$', '$json', 'return (' + String(expr).replace(/^=\{\{/, '').replace(/\}\}$/, '') + ');')($, $json);
let reloj = Date.UTC(2026, 11, 28, 14, 5); Date.now = () => (reloj += 7);
const Real = Date; globalThis.Date = class extends Real { constructor(...a){ if (a.length) super(...a); else super(reloj); } };

// Redis de mentira. "caido" hace fallar el INCR; "whatsapp" decide que contesta el envio al grupo.
const vence = {}; let espera = 20000;
let redis = {}, caido = false, whatsapp = 'bien', mandados = [];
const sale = (w, k, i = 0) => (((w.connections[k] || {}).main || [])[i] || []).map(x => x.node);

console.log('=== lo que se anota al pasarle la cuenta ===');
const cuenta = (n, dia = 'lunes 28 de diciembre') => '*CUENTA AUTORIZADA USD*\n_Válida solo hoy, ' + dia + '_\n\n🏦1) ' + n + '\n*Banco Inventado Ahorro*\nC.I: 0911111111\n*Ana Prueba*\n\n*CONTACTANOS AL 0990000009*';
const HOY = cuenta('2200 111 222'), VIEJA = cuenta('3300444555');
// La hoja: lo de la app, con comillas. "HOY" es la fila que toca el lunes 28/12.
const enHoja = n => cuenta(n).replace(/\n_Válida[^\n]*/, '');
const fila = (metodo, n, si = 'SI', tipo = 'MAYOR', pais = 'Ecuador') => ({ metodo, n, si, tipo, pais });
const aCsv = fs => ['Pais,Metodo,Disponible,Datos,Notas,Tipo'].concat(fs.map(x => [x.pais, x.metodo, x.si, '"' + enHoja(x.n) + '"', '', x.tipo].join(','))).join('\n');
let hoja = '', google = 'bien', redisLee = 'bien', redisEscribe = 'bien', aCarolina = 'bien', turnoLee = 'bien';
let nMsg = 0;
const pasaCuenta = (textos, { modo = 'mayor', jid = JID, alt = jid, forma = 1 } = {}) => {
  const envios = textos.map(t => { const key = { id: '3EB0MSG' + (++nMsg) }; return { json: forma ? { success: true, data: { key } } : { key } }; });
  const datos = { 'Cuando lo Llama el Bot': [{ json: { body: { data: { key: { remoteJid: jid, remoteJidAlt: alt } } } } }], 'Code in JavaScript': [{ json: { modo, cuentas: [{ Pais: 'Ecuador', Datos: HOY }, { Pais: 'Zelle', Datos: '*CUENTA AUTORIZADA*\nana@prueba.com' }] } }],
    'Separar Respuesta': textos.map(output => ({ json: { output } })) };
  const $ = n => ({ first: () => datos[n][0], all: () => datos[n] });
  const r = new Function('$', '$input', js(IA, 'Cuenta para Verificar'))($, { all: () => envios });
  const g = nodo(IA, 'Redis Guardar Cuenta Verificar').parameters;
  for (const x of r) redis[ev(g.key, $, x.json)] = ev(g.value, $, x.json);
  return { ids: envios.map(e => (e.json.data || e.json).key.id), n: r.length };
};
{ const p = pasaCuenta(['Te paso la cuenta de Ecuador 👇', HOY]); const v = JSON.parse(redis['cuentaVentas:' + p.ids[1]] || '{}');
  chk(p.n === 1 && v.texto === HOY && v.estado === 'vale' && v.dia === '2026-12-28' && v.num === '2200111222', 'se anota solo el mensaje de la cuenta, igualita', JSON.stringify(v)); }
{ const p = pasaCuenta([HOY], { forma: 0 }); chk(p.n === 1, 'tambien si Evolution contesta sin "data"'); }
chk(pasaCuenta([HOY], { jid: OTRO }).n === 0, 'a otra persona (aunque pida la misma cuenta): nada');
chk(pasaCuenta([HOY], { jid: '777@lid', alt: JID }).n === 1, 'Carolina tambien cuando WhatsApp la manda como @lid');
chk(pasaCuenta(['Hola 👋 ¿En qué puedo ayudarle hoy?']).n === 0, 'un mensaje que no es cuenta: nada');
{ const p = pasaCuenta([VIEJA]); chk(JSON.parse(redis['cuentaVentas:' + p.ids[0]]).estado === 'otra', 'una cuenta que no es la de hoy no vale, aunque repita la cedula y el telefono'); }
{ const p = pasaCuenta(['*CUENTA AUTORIZADA*\nAna@Prueba.com']); chk(JSON.parse(redis['cuentaVentas:' + p.ids[0]]).estado === 'vale', 'una cuenta sin numero (correo) se reconoce'); }

console.log('=== el emoji en el bot principal ===');
const TODOS = ['👍', '✅', '🙏🏽', '👌', '❤️', '😂', '🎉', '🙋🏻‍♀️', '✔️', '💯'];
const principal = (key, message) => {
  const nodos = { 'Webhook Evolution API': [{ json: { body: { event: 'messages.upsert', data: { key, message, messageTimestamp: Math.floor(Date.now() / 1000) } } } }] };
  const $ = n => { if (!nodos[n]) throw new Error('sin ' + n); return { first: () => nodos[n][0], all: () => nodos[n] }; };
  return new Function('$', '$input', js(BOT, 'Solo Estos Numeros'))($, { all: () => nodos['Webhook Evolution API'], first: () => nodos['Webhook Evolution API'][0] });
};
const reac = (id, text) => ({ reactionMessage: { key: { remoteJid: '777@lid', fromMe: true, id }, text } });
{ const r = principal({ remoteJid: JID, remoteJidAlt: JID, fromMe: false, id: 'A5R1' }, reac('3EB0X', '👍'));
  chk(r.length === 1 && r[0].json.accionPausa === 'cuentaVentas' && r[0].json.stanzaId === '3EB0X' && r[0].json.quien === 'Carolina' && r[0].json.jid === JID, 'emoji de Carolina a un mensaje del bot', JSON.stringify(r)); }
{ const r = principal({ remoteJid: JID, remoteJidAlt: JID, fromMe: true, id: 'A5R2' }, reac('3EB0X', '👍'));
  chk(r.length === 1 && r[0].json.accionPausa === 'cuentaVentas' && r[0].json.quien === 'Kelvin', 'emoji de Kelvin ahi: vale y no pausa el bot', JSON.stringify(r)); }
chk((principal({ remoteJid: JID, fromMe: true, id: 'A5R3' }, reac('A5NORMAL', '❤️'))[0] || { json: {} }).json.accionPausa === 'pausar', 'emoji de Kelvin a un mensaje de ella: como antes (pausa)');
chk(principal({ remoteJid: JID, fromMe: false, id: 'A5R4' }, reac('A5NORMAL', '❤️')).length === 0, 'emoji de Carolina a un mensaje que no es del bot: nada');
chk(principal({ remoteJid: OTRO, remoteJidAlt: OTRO, fromMe: false, id: 'A5R5' }, reac('3EB0X', '👍')).length === 0, 'emoji de un cliente en su chat: nada, como antes');
chk((principal({ remoteJid: OTRO, fromMe: true, id: 'A5R6' }, reac('3EB0X', '👍'))[0] || { json: {} }).json.accionPausa === 'pausar', 'emoji de Kelvin en el chat de un cliente: como antes (pausa)');
{ const r = principal({ remoteJid: '593961230380-1601657528@g.us', fromMe: false, id: 'A5R7', participant: '777@lid', participantAlt: JID }, reac('3EB0X', '👍'));
  chk(r.length === 1 && r[0].json.accionPausa === 'efectivo', 'su emoji en TRANSFERIR sigue siendo efectivo / deposito'); }

console.log('=== el recorrido completo ===');
// Camina las conexiones de verdad. reacciona() llega hasta la espera; lo que devuelve sigue despues de los 20 segundos.
const reacciona = (stanzaId, emoji, quien = 'Carolina') => recorreOP({ accionPausa: 'cuentaVentas', stanzaId, emoji, idReaccion: 'R' + reloj, quien, jid: JID });
const recorreOP = llega => {
  const datos = { 'Cuando lo Llama el Bot': llega };
  const $ = n => { if (!(n in datos)) throw new Error('nodo no ejecutado ' + n); return { first: () => ({ json: datos[n] }) }; };
  let varios = null;   // cuando un nodo saca mas de un renglon, el envio sale una vez por cada uno
  const paso = (n, entra) => {
    const x = nodo(OP, n), p = x.parameters; let r, rama = 0;
    if (x.type.endsWith('.code')) { const s = new Function('$', '$input', js(OP, n))($, { first: () => ({ json: entra }) }); if (!s.length) return null; r = s[0].json; varios = s.length > 1 ? s.map(z => z.json) : null; }
    else if (x.type.endsWith('.if')) { r = entra; rama = ev(p.conditions.boolean[0].value1, $, entra) === p.conditions.boolean[0].value2 ? 0 : 1; }
    else if (x.type.endsWith('.wait')) return { espera: true, r: entra, sig: sale(OP, n) };
    else if (x.type.endsWith('.redis')) {
      const k = ev(p.key, $, entra);
      if (p.operation === 'get') r = (k === 'monedasJK' && redisLee !== 'bien') || (k === 'turnoCuentasJK' && turnoLee !== 'bien') ? { error: 'x' } : { [p.propertyName]: redis[k] ?? null };
      else if (p.operation === 'set' && k === 'monedasJK' && redisEscribe !== 'bien') r = { error: 'x' };
      else if (p.operation === 'set') { redis[k] = ev(p.value, $, entra); r = entra; }
      else if (p.operation === 'delete') { delete redis[k]; r = entra; }
      else if (caido) r = { error: 'Redis caido' };
      else { if (vence[k] && reloj > vence[k]) delete redis[k]; vence[k] = p.expire ? reloj + p.ttl * 1000 : 0; redis[k] = String(Number(redis[k] || 0) + 1); r = { [k]: Number(redis[k]) }; }
    } else if (n === 'Consultar Cuentas') r = google === 'bien' ? { data: hoja } : google === 'html' ? { data: '<html>error</html>' } : { error: 'timeout' };
    else {
      const lista = varios || [entra]; varios = null;
      for (const x of lista.slice(0, -1)) mandados.push(JSON.parse(ev(p.jsonBody, $, x)));
      const c = JSON.parse(ev(p.jsonBody, $, lista[lista.length - 1]));
      if (c.number === VENTAS && whatsapp !== 'bien') r = whatsapp === 'error' ? { error: 'timeout' } : {};
      else { mandados.push(c); r = n === 'Pasar Cuenta Siguiente' && aCarolina !== 'bien' ? { error: 'timeout' } : { key: { id: '3EB0Z' + (++nMsg) } }; }
    }
    datos[n] = r; return { r, sig: sale(OP, n, rama) };
  };
  const camina = (n, entra) => { for (;;) { const s = paso(n, entra); if (!s) return null; if (s.espera) return () => { reloj += espera; return camina(s.sig[0], s.r); }; if (!s.sig.length) return null; if (s.sig.length > 1) throw new Error('rama doble en ' + n); n = s.sig[0]; entra = s.r; } };
  const sigue = camina(sale(OP, 'Router Operadoras', 4)[0], datos['Cuando lo Llama el Bot']);
  return () => { mandados = []; if (sigue) sigue(); return mandados; };
};
const BASE = [fila('Banco Uno Ahorro', '1100111222'), fila('Banco Pichincha Ahorro', '7700111222'), fila('Banco Dos Ahorro', '2200 111 222'), fila('Banco Apagado', '9900111222', 'NO'), fila('Mutualista Pichincha', '3300111222'),
  fila('Banco Guayaquil', '8800111222'), fila('Banco Detal', '6600111222', 'SI', 'DETAL'), fila('Banco Pichincha Corriente', '7711222333'), fila('Interbank', '5500111222', 'SI', 'AMBOS', 'Perú')];
const hojaBase = (() => {   // se corre el orden hasta que la que toca el lunes 28/12 sea HOY
  const { deHoy } = new Function(js(OP, 'Decidir Cuenta Verificada').split('// Pasaron 20 segundos')[0] + '\nreturn { deHoy: c => cualCuentaJK(cuentasDelMayorJK(c, null).ecuador.Datos) };')();
  for (let i = 0; i < BASE.length; i++){ const c = BASE.slice(i).concat(BASE.slice(0, i)); if (deHoy(aCsv(c)) === '2200111222') return c; }
  throw new Error('no hay orden que de HOY');
})();
const limpio = () => { redis = {}; for (const k in vence) delete vence[k]; caido = false; turnoLee = whatsapp = google = redisLee = redisEscribe = aCarolina = 'bien'; hoja = aCsv(hojaBase); return pasaCuenta(['Te paso la cuenta 👇', HOY]).ids; };
const cambio = s => s.length === 3 && s[0].number === JID && s[0].text === 'Esa no sirve, te paso la siguiente 👇' && s[1].number === JID && /^\*CUENTA AUTORIZADA USD\*\n_Válida solo hoy, /.test(s[1].text) && s[2].number === AVISOS && /no sirve/.test(s[2].text);
const paso = s => s.length === 2 && s[0].number === VENTAS && s[0].text === HOY && s[1].number === JID && s[1].text === 'Listo, ya la pasé ✅';
for (const e of TODOS) { const [, id] = limpio(); const s = reacciona(id, e)(); chk(paso(s), e + ' -> la misma cuenta a VENTAS MAYOR y "Listo, ya la pasé ✅"', JSON.stringify(s)); }
for (const e of ['❌', '✖️', '✖', '❎', '🚫', '⛔']) { const [, id] = limpio(); const s = reacciona(id, e)(); chk(esX(e) && cambio(s) && !s.some(x => x.number === VENTAS), e + ' -> no sale; pasa la siguiente y avisa', JSON.stringify(s)); }
{ const [, id] = limpio(); const a = reacciona(id, '❌'), b = reacciona(id, '👍'); const s1 = a(), s2 = b(); chk(!s1.length && paso(s2), 'X corregida antes de 20 segundos: sale, sin aviso', JSON.stringify([s1, s2])); }
{ const [, id] = limpio(); const a = reacciona(id, '👍'), b = reacciona(id, '❌'); const s1 = a(), s2 = b(); chk(!s1.length && cambio(s2), '👍 cambiado por X a tiempo: no sale y pasa la siguiente', JSON.stringify([s1, s2])); }
{ const [, id] = limpio(); const a = reacciona(id, '👍'), b = reacciona(id, ''); chk(!a().length && !b().length, 'quita el emoji a tiempo: no sale nada'); }
{ const [, id] = limpio(); const a = reacciona(id, '👍'), b = reacciona(id, '❤️'); chk(!a().length && paso(b()), 'dos emojis seguidos: sale una sola vez'); chk(!reacciona(id, '👌')().length, 'otro emoji mas tarde: no se repite'); chk(!reacciona(id, '')().length, 'quitarlo despues: nada');
  const s = reacciona(id, '❌')(); chk(cambio(s) && /ya había salido a VENTAS MAYOR/.test(s[2].text) && /avisar allá/.test(s[2].text) && !s.some(x => x.number === VENTAS), 'X cuando ya salio: cambia igual y dice que hay que avisar alla', JSON.stringify(s)); chk(!reacciona(id, '✖️')().length, 'la misma X otra vez: cuenta una sola vez'); }
{ limpio(); const a = pasaCuenta([HOY]).ids[0], b = pasaCuenta([HOY]).ids[0]; chk(paso(reacciona(a, '👍')()) && !reacciona(b, '👍')().length, 'la pide dos veces y marca las dos: sale una sola vez ese dia');
  redis = {}; const c = pasaCuenta([HOY]).ids[0], d = pasaCuenta([HOY]).ids[0], x = reacciona(c, '👍', 'Carolina'), y = reacciona(d, '👍', 'Kelvin'); chk(paso(x()) && !y().length, 'Carolina y Kelvin a la vez: una sola'); }
{ const [, id] = limpio(); reloj += 86400000; const s = reacciona(id, '👍')(); chk(s.length === 1 && s[0].number === JID && /otro día/.test(s[0].text), 'cuenta de ayer: no sale y se lo dice', JSON.stringify(s)); reloj -= 86400000; }
{ limpio(); const id = pasaCuenta([HOY], { modo: 'detal' }).ids[0]; const s = reacciona(id, '👍')(); chk(s.length === 1 && s[0].number === JID && /modo mayor/.test(s[0].text), 'cuenta del detal: no sale y le dice que escriba "modo mayor"', JSON.stringify(s)); }
{ limpio(); const id = pasaCuenta([VIEJA]).ids[0]; const s = reacciona(id, '👍')(); chk(s.length === 1 && s[0].number === JID && /no es la cuenta que toca hoy/.test(s[0].text), 'una cuenta que no toca hoy: no sale'); }
{ const [saludo] = limpio(); chk(!reacciona(saludo, '👍')().length && !reacciona('3EB0OTRO', '👍')().length, 'emoji a otro mensaje del bot: nada'); }
for (const w of ['error', 'vacio']) { const [, id] = limpio(); whatsapp = w; const s = reacciona(id, '👍')(); chk(s.length === 1 && s[0].number === JID && /No pude confirmar/.test(s[0].text), 'falla el envio (' + w + '): no se le dice que se paso', JSON.stringify(s));
  whatsapp = 'bien'; chk(paso(reacciona(id, '👌')()), '... y con otro emoji se intenta de nuevo'); }
{ const [, id] = limpio(); caido = true; const s = reacciona(id, '👍')(); chk(s.length === 1 && s[0].number === JID, 'si Redis no puede marcarla: no sale y se le dice', JSON.stringify(s)); }

console.log('=== la X pasa a la que sigue ===');
const DIA = 86400000, LUN = Real.UTC(2026, 11, 28, 14, 5), num = t => cual(t), v = () => JSON.parse(redis.monedasJK || '{}');
const el = (dias, h = hojaBase) => { limpio(); reloj = LUN + dias * DIA; hoja = aCsv(h); return h; };
const mayorDa = () => (n => n && num(n.Datos))(new Function('csv', 'red', 'tur', js(OP, 'Decidir Cuenta Verificada').split('// Pasaron 20 segundos')[0] + '\nreturn cuentasDelMayorJK(csv, red, tur).ecuador;')(hoja, redis.monedasJK, redis.turnoCuentasJK));
// lo que les da a los clientes: el bloque de los OTROS bots, tal como estan construidos (chat privado de mayorista y grupos del mayor)
const parte = (w, n, extra) => { const c = nodo(w, n).parameters.jsCode.replace(/\r/g, ''), p = c.indexOf('function parseCSV(text){'), i = c.indexOf('// ===== CUENTAS con ROTACION DIARIA');
  return c.slice(p, c.indexOf('\n}\n', p) + 3) + c.slice(i, c.indexOf('// ===== PERFIL DEL CLIENTE', i)); };
const bloqueIA = parte(IA, 'Code in JavaScript');
const cliente = modo => { const r = new Function('$', 'modo', 'const memoria = {}, respaldo = {}, HORAS_RESPALDO_CUENTAS = 0, copiaVigente = () => false;\n' + bloqueIA + '\nreturn cuentas;')(n => ({ first: () => ({ json: n === 'Redis Leer Monedas' ? { monedas: redis.monedasJK } : n === 'Redis Leer Turno Cuentas' ? { turno: redis.turnoCuentasJK } : { data: hoja } }) }), modo).find(c => c.Pais === 'Ecuador'); return r && num(r.Datos); };
const MAY = leer('workflow_mayor.json'), cm = nodo(MAY, 'Decidir Publicacion').parameters.jsCode.replace(/\r/g, ''), iM = cm.indexOf('function cuentaHoyDe(pais){'), fM = cm.indexOf('\n}\n', cm.indexOf("return c ? String(c.Datos || '')", iM)) + 3;
const enGrupo = () => num(new Function('$', cm.slice(iM, fM) + "\nreturn cuentaHoyDe('ecuador');")(n => ({ first: () => ({ json: n === 'Leer Tasas' ? { data: hoja } : n === 'Redis Leer Turno Cuentas' ? { turno: redis.turnoCuentasJK } : { monedas: redis.monedasJK } }) })));
const pide = n => { const t = n; return new Function('csv', 'red', 'tur', js(OP, 'Decidir Cuenta Verificada').split('// Pasaron 20 segundos')[0] + '\nreturn cuentasDelMayorJK(csv, red, tur).ecuador.Datos;')(hoja, redis.monedasJK, redis.turnoCuentasJK); };
const anota = texto => { const id = '3EB0MSG' + (++nMsg); redis['cuentaVentas:' + id] = JSON.stringify({ texto, estado: 'vale', dia: new Real(reloj - 5 * 3600000).toISOString().slice(0, 10), num: num(texto) }); return id; };
const ultima = () => '3EB0Z' + (nMsg - 1);   // el mensaje de la cuenta (el ultimo id es el del aviso)
const recorre = (dias, h, veces) => { el(dias, h); let id = anota(pide()); const r = [num(JSON.parse(redis['cuentaVentas:' + id]).texto)], textos = []; for (let i = 0; i < veces; i++){ const s = reacciona(id, '❌')(); if (!cambio(s)) return { r, textos, malo: s }; r.push(num(s[1].text)); textos.push(s); id = ultima(); } return { r, textos, id }; };
const orden = (h, sirve) => h.filter(sirve).map(x => x.n.replace(/ /g, ''));
const semana = x => x.pais === 'Ecuador' && x.si === 'SI' && x.tipo !== 'DETAL' && (!/Pichincha|Guayaquil/.test(x.metodo) || /Mutualista/.test(x.metodo));
const finde = x => x.pais === 'Ecuador' && x.si === 'SI' && x.tipo !== 'DETAL' && /Banco (Pichincha|Guayaquil)/.test(x.metodo);
const sigue = (r, o) => r.every((x, i) => o.includes(x) && (!i || x === o[(o.indexOf(r[i - 1]) + 1) % o.length]));
for (const [d, nom, sirve] of [[0, 'lunes', semana], [3, 'jueves', semana], [4, 'viernes', finde], [5, 'sabado', finde], [6, 'domingo', finde]]){
  const o = orden(hojaBase, sirve), { r, textos, malo } = recorre(d, hojaBase, o.length + 1);
  chk(!malo && o.length === 3 && sigue(r, o), nom + ': sigue el orden de la hoja en su grupo y de la ultima vuelve a la primera (' + r.map(x => x.slice(0, 2)) + ')', JSON.stringify(malo || [r, o]));
  chk(!malo && textos.map(s => /vuelta completa/.test(s[2].text)).join() === 'false,false,true,false', '   ...y el aviso dice cuando dio la vuelta completa', textos.map(s => s[2].text).join('\n--\n'));
}
{ el(0); const antes = cliente('detal'), t0 = pide(), id = anota(t0); chk(cliente('mayor') === num(t0) && enGrupo() === num(t0), 'antes de la X todos dan la del turno');
  const s = reacciona(id, '❌')(), n = num(s[1].text);
  chk(n !== num(t0) && cliente('mayor') === n && enGrupo() === n && mayorDa() === n, 'los clientes del mayor (grupos y privado) reciben la nueva');
  chk(cliente('detal') === antes && antes === '6600111222', 'el detal no cambia');
  chk(s[1].text === pide() && /_Válida solo hoy, lunes 28 de diciembre_/.test(s[1].text), 'va aparte, con el formato y la fecha de siempre', s[1].text);
  chk(s[2].text.includes('termina en ' + num(t0).slice(-4)) && s[2].text.includes('termina en ' + n.slice(-4)) && /Ya se la pasé a Carolina/.test(s[2].text), 'el aviso dice cual se descarto y cual quedo', s[2].text);
  const a = JSON.parse(redis['cuentaVentas:' + ultima()] || '{}'); chk(a.texto === s[1].text && a.estado === 'vale' && a.num === n, 'la nueva queda anotada', JSON.stringify(a));
  const ok = reacciona(ultima(), '👍')(); chk(ok.length === 2 && ok[0].number === VENTAS && ok[0].text === s[1].text, 'su emoji a la nueva la manda a VENTAS MAYOR', JSON.stringify(ok));
  const viejo = reacciona(id, '👍')(); chk(viejo.length === 1 && viejo[0].number === JID && /ya no es la cuenta de hoy/.test(viejo[0].text), 'un emoji a la descartada ya no la manda al grupo', JSON.stringify(viejo));
  reloj += DIA; const m = cliente('mayor'); const g = redis.monedasJK; delete redis.monedasJK; chk(m === cliente('mayor') && enGrupo() === m, 'al dia siguiente sigue el turno normal'); redis.monedasJK = g; }
{ el(0); const t0 = pide(), a = anota(t0), b = anota(t0); const s1 = reacciona(a, '❌')(), vig = mayorDa(), s2 = reacciona(b, '❌')();
  chk(cambio(s1) && s2.length === 1 && s2[0].number === JID && s2[0].text.includes('termina en ' + vig.slice(-4)) && mayorDa() === vig, 'X a otra copia de la descartada: no salta otra, dice cual es la vigente', JSON.stringify(s2)); }
{ el(0); const t0 = pide(), id = anota(t0); reacciona(id, '❌')(); const vig = mayorDa(); chk(!reacciona(id, '')().length, 'quitar la X despues: nada'); const s = reacciona(id, '❌')(); chk(s.length === 1 && mayorDa() === vig, 'quitarla y ponerla otra vez: tampoco salta', JSON.stringify(s)); }
{ el(0); const t0 = pide(), a = anota(t0), b = anota(t0); redis['cuentaVentasCambio:2026-12-28:' + num(t0)] = '1'; chk(!reacciona(a, '❌')().length && !redis.monedasJK, 'dos X a la vez a dos copias: el candado deja pasar una sola'); }
{ el(0); const id = anota(pide()), otra = orden(hojaBase, semana).find(x => x !== num(pide())), f0 = hojaBase.find(x => x.n === otra);
  redis.monedasJK = JSON.stringify({ dia: '2026-12-28', m: {}, cuentas: { ecuador: { id: f0.metodo.toLowerCase() + '|' + otra } } }); const g = redis.monedasJK;
  const s = reacciona(id, '❌')(); chk(mayorDa() === otra && s.length === 1 && s[0].number === JID && s[0].text.includes(otra.slice(-4)) && redis.monedasJK === g, 'si "hoy pasa la..." ya la habia cambiado: no salta, dice la vigente', JSON.stringify(s)); }
{ el(5); const f0 = hojaBase.find(x => x.metodo === 'Banco Uno Ahorro'), turno = mayorDa(); redis.monedasJK = JSON.stringify({ dia: '2027-01-02', m: {}, cuentas: { ecuador: { id: 'banco uno ahorro|' + f0.n } } });
  const s = reacciona(anota(pide()), '❌')(); chk(cambio(s) && num(s[1].text) === turno, 'X a una dicha a mano que no es del grupo del dia: sigue la del turno', JSON.stringify(s)); }
{ el(0); const antes = { dia: '2026-12-28', m: { BINANCE: { e: 'si', max: 3000, t: 5, lado: { mayor: 'no' } }, Venezuela: { e: 'no', hoja: 'no', tHoja: 9 } }, cuentas: { peru: { id: 'interbank|5500111222' } }, efectivoMayor: true, loQueSea: [1] };
  redis.monedasJK = JSON.stringify(antes); const s = reacciona(anota(pide()), '❌')(), d = v(), ec = d.cuentas.ecuador; delete d.cuentas.ecuador;
  chk(cambio(s) && ec.id && JSON.stringify(d) === JSON.stringify(antes), 'monedasJK conserva todo lo demas (monedas, lado, hoja, efectivoMayor, Peru)', JSON.stringify(v())); }
{ el(0); redis.monedasJK = JSON.stringify({ dia: '2026-12-27', m: { ZELLE: { e: 'si' } }, efectivoMayor: true }); reacciona(anota(pide()), '❌')(); chk(v().dia === '2026-12-28' && !v().m.ZELLE && !v().efectivoMayor && v().cuentas.ecuador.id, 'lo anotado ayer no se arrastra', redis.monedasJK); }
{ const h = hojaBase.filter(x => !finde(x) || x.metodo === 'Banco Guayaquil'); el(5, h); const id = anota(pide()), s = reacciona(id, '❌')();
  chk(s.length === 2 && s[0].number === JID && /única cuenta/.test(s[0].text) && s[1].number === AVISOS && /no hay otra/.test(s[1].text) && !redis.monedasJK, 'si solo hay una en el grupo del dia: no la repite, lo dice a ella y a avisos', JSON.stringify(s)); }
{ el(0); const id = anota(pide()), o = orden(hojaBase, semana), prim = num(pide()); chk(reacciona(id, '👍')()[0].number === VENTAS, 'sale al grupo...'); let i = id; for (let k = 0; k < o.length; k++){ reacciona(i, '❌')(); i = ultima(); }
  const s = reacciona(i, '👍')(); chk(mayorDa() === prim && s.length === 2 && s[0].number === VENTAS && num(s[0].text) === prim, '...y si vuelve por la rotacion y la aprueban, sale otra vez', JSON.stringify(s)); }
{ el(0); const id = anota(pide()); reloj += DIA; const s = reacciona(id, '❌')(); chk(s.length === 1 && s[0].number === JID && /ya no es la cuenta de hoy/.test(s[0].text) && !redis.monedasJK, 'X a la de ayer: no cambia nada', JSON.stringify(s)); }
{ el(0); const pe = cuenta('5500111222'), id = anota(pe), s = reacciona(id, '❌')(); chk(s.length === 1 && s[0].number === AVISOS && !redis.monedasJK, 'X a la cuenta de otro pais: solo se avisa, no mueve Ecuador', JSON.stringify(s)); chk(reacciona(anota(pe), '👍')()[0].number === VENTAS, '   ...y con emoji sale como siempre'); }
{ el(0); const id = pasaCuenta([HOY], { modo: 'detal' }).ids[0], s = reacciona(id, '❌')(); chk(s.length === 1 && s[0].number === AVISOS && !redis.monedasJK, 'X a la del detal: solo se avisa', JSON.stringify(s)); }
for (const [q, f0] of [['Google no contesta', () => { google = 'error'; }], ['Google da una pagina de error', () => { google = 'html'; }], ['Redis no se deja leer', () => { redisLee = 'mal'; }], ['Redis no se deja escribir', () => { redisEscribe = 'mal'; }]]){
  el(0); const id = anota(pide()); f0(); const s = reacciona(id, '❌')(); chk(s.length === 2 && s[0].number === JID && /ponerla|pónsela otra vez/.test(s[0].text) && s[1].number === AVISOS && /no pude cambiarla/.test(s[1].text) && !redis.monedasJK, q + ': no dice que cambio; lo avisa', JSON.stringify(s));
  google = redisLee = redisEscribe = 'bien'; reacciona(id, '')(); chk(cambio(reacciona(id, '❌')()), '   ...quitarla y ponerla otra vez si la cambia'); }
{ el(0); const id = anota(pide()); google = 'error'; const s = reacciona(id, '👍')(); chk(s[0].number === VENTAS, 'si Google falla, aprobar la cuenta sigue funcionando', JSON.stringify(s)); }
{ el(0); const t0 = pide(), a = anota(t0), b = anota(t0); reacciona(a, '❌')(); google = 'error'; const s = reacciona(b, '👍')(); chk(s.length === 1 && s[0].number === JID, '...pero no la que ya tuvo X', JSON.stringify(s)); }
{ el(0); aCarolina = 'mal'; const s = reacciona(anota(pide()), '❌')(); chk(cambio(s) && /No pude confirmar que le llegó/.test(s[2].text), 'si no le llega la nueva a Carolina, el aviso lo dice', JSON.stringify(s)); }

console.log('=== "usemos la de ayer" y el orden sin saltarse ninguna (29/12) ===');
{ const { pideCuentaPrivadoJK } = new Function(readFileSync('disponibilidad_jk.js', 'utf8') + '\n' + readFileSync('cuenta_hoy_jk.js', 'utf8') + '\nreturn { pideCuentaPrivadoJK };')();
  const corto = r => !r ? 'nada' : (r.duda ? 'duda' : r.ayer ? 'ayer' : r.buscar.join('+')) + (r.rechaza ? '!' : '');
  for (const [t, e] of [['Esta no usemos la de ayer que tiene menos', 'ayer!'], ['usemos la de ayer', 'ayer'], ['La misma de ayer', 'ayer'], ['pasa la de ayer', 'ayer'], ['Pásame la misma cuenta de ayer porfa', 'ayer'], ['No, usemos la de ayer', 'ayer!'], ['esa no sirve, dame la de ayer', 'ayer!'],
    ['Buen día usemos la misma de ayer', 'ayer'], ['hoy usamos la cuenta de ayer', 'ayer'], ['mejor la de ayer', 'ayer'], ['no usemos la de ayer', 'duda'], ['ya no usemos la de ayer', 'duda'], ['usemos la internacional', 'internacional'], ['usemos la de Pichincha', 'pichincha'], ['usemos la de Rosita', 'rosita'],
    ['esta no, pasa la 23 de julio de Rosita', '23+julio+rosita!'], ['usemos la que termina en 1234', '1234'], ['Pásame la cuenta porfavor', 'nada'], ['Pásame la cuenta por favor', 'nada'], ['Cuenta para depositar en Ecuador', 'nada'], ['Buenas, cuenta para transferir en Ecuador', 'nada'], ['pásame la cuenta de Pichincha', 'nada'],
    ['la de ayer no cayó', 'nada'], ['me pasaste la de ayer', 'nada'], ['ya cayó lo de ayer', 'nada'], ['¿usamos la de ayer?', 'nada'], ['cuánto cayó en la de ayer', 'nada'], ['la cuenta de ayer está bloqueada', 'nada'], ['usemos la cuenta de Colombia', 'nada'], ['usemos la de ayer del detal', 'nada'],
    ['pasa la plata al pichincha', 'nada'], ['usemos la app', 'nada'], ['Cierre del lunes', 'nada'], ['esta no', 'nada'], ['ayuda', 'nada'], ['cuanto llevamos', 'nada']]) chk(corto(pideCuentaPrivadoJK(t)) === e, '"' + t + '" -> ' + e, corto(pideCuentaPrivadoJK(t))); }
// el mensaje entra por el bot principal y sigue por Operadoras, como en la vida real. null = no fue esto (sigue a la IA como siempre)
const escribe = (texto, { quien = 'Carolina', cita = '' } = {}) => { const de = { remoteJid: JID, remoteJidAlt: JID, fromMe: quien === 'Kelvin', id: 'A5T' + (++nMsg) };
  let r = []; try { r = principal(de, cita ? { extendedTextMessage: { text: texto, contextInfo: { stanzaId: cita } } } : { conversation: texto }); } catch(x){ return null; }   // sigue a los nodos de despues
  if (!r.length || r[0].json.accionPausa !== 'cuentaVentas') return null; mandados = []; recorreOP(r[0].json); return mandados; };
const listo = (s, n) => !!s && s.length === 3 && s[0].number === JID && /^Listo, hoy usamos/.test(s[0].text) && s[1].number === JID && num(s[1].text) === n && s[2].number === AVISOS;
const dia = d => { reloj = LUN + d * DIA; }, todos = () => { const a = [cliente('mayor'), enGrupo(), mayorDa()]; return a.every(x => x === a[0]) ? a[0] : 'DISTINTAS ' + a; };
const LIM = JSON.stringify({ corr: { '2026-12-29': 0 }, fijas: {} });   // sin el 29/12 que ya trae anotado el bloque
const nuevo = d => { limpio(); redis.turnoCuentasJK = LIM; dia(d); return orden(hojaBase, semana); };
const ve = (d, o) => { dia(d); redis.monedasJK = undefined; return o ? o.indexOf(todos()) : todos(); };
for (const [q, f0] of [['solo el texto', () => escribe('usemos la de ayer')], ['citando la cuenta', () => escribe('Esta no usemos la de ayer', { cita: anota(pide()) })], ['lo escribe Kelvin ahi', () => escribe('usemos la de ayer', { quien: 'Kelvin' })]]){
  const o = nuevo(0), lun = todos(); dia(1); const mar = todos(), s = f0(); chk(lun !== mar && listo(s, lun) && todos() === lun, q + ': pone la de ayer en todos los bots, se la pasa y avisa', JSON.stringify(s));
  chk(/Mañana sigue el orden/.test(s[2].text) && /ya había salido a VENTAS MAYOR/.test(s[2].text), '   ...el aviso dice que mañana sigue el orden', s[2].text);
  const ok = reacciona(ultima(), '👍')(); chk(ok.length === 2 && ok[0].number === VENTAS && num(ok[0].text) === lun, '   ...y con su emoji sale a VENTAS MAYOR', JSON.stringify(ok));
  chk(ve(2) === mar && ve(3) === o[(o.indexOf(mar) + 1) % o.length], '   ...mañana va la que tocaba hoy, y pasado la siguiente', ve(2) + ' / ' + ve(3)); }
{ nuevo(0); const lun = todos(); dia(1); const mar = todos(), id = anota(pide()), x = reacciona(id, '❌'); reloj += 11000; const s = escribe('Esta no usemos la de ayer que tiene menos', { cita: id }); reloj -= 11000; const tarde = x();
  chk(listo(s, lun) && !tarde.length && todos() === lun, 'X y a los 11 segundos el texto: una sola cuenta, la de ayer', JSON.stringify([s, tarde])); chk(ve(2) === mar, '   ...y mañana la que tocaba'); }
{ nuevo(0); const lun = todos(); dia(1); const id = anota(pide()); const s = escribe('usemos la de ayer'), x = reacciona(id, '❌')(); chk(listo(s, lun) && !x.length && todos() === lun, 'el texto y despues la X: gana el texto', JSON.stringify(x)); }
{ nuevo(0); const lun = todos(); dia(1); const mar = todos(), x = reacciona(anota(pide()), '❌')(), s = escribe('usemos la de ayer'); chk(cambio(x) && listo(s, lun) && todos() === lun && ve(2) === mar, 'la X ya paso la siguiente y luego escribe: queda la de ayer y mañana la que tocaba', JSON.stringify(s)); }
{ const o = nuevo(0); dia(1); const mar = todos(); escribe('esta no, usemos la de ayer'); const s = reacciona(ultima(), '❌')(), n = num(s[1].text); chk(cambio(s) && n !== mar && n === o[(o.indexOf(mar) + 1) % o.length], 'X tambien a la de ayer: no vuelve a la que ya rechazo hoy', JSON.stringify(s)); }
{ nuevo(0); const lun = todos(); dia(1); const mar = todos(); escribe('usemos la de ayer'); const g = redis.turnoCuentasJK, s = escribe('usemos la de ayer'); chk(s.length === 1 && /ya es la cuenta de hoy/.test(s[0].text) && redis.turnoCuentasJK === g && todos() === lun && ve(2) === mar, 'lo dice dos veces: cuenta una sola', JSON.stringify(s)); }
{ const o = nuevo(0), lun = todos(); dia(1); const mar = todos(); escribe('usemos la de ayer'); delete redis.monedasJK; dia(2); chk(todos() === mar, 'dos dias seguidos: el segundo tocaba la del martes...'); const s = escribe('usemos la de ayer'); chk(listo(s, lun) && ve(3) === mar && ve(7) === o[(o.indexOf(mar) + 1) % o.length], '   ...y el jueves sigue tocando esa, sin saltarse ninguna', JSON.stringify(s)); }
{ nuevo(0); dia(1); const mar = todos(), s = escribe('no usemos la de ayer'); chk(s.length === 1 && s[0].number === JID && /usemos la de ayer/.test(s[0].text) && !redis.monedasJK && todos() === mar, '"no usemos la de ayer": pregunta y no cambia nada', JSON.stringify(s)); }
for (const t of ['Pásame la cuenta porfavor', 'Cuenta para depositar en Ecuador', 'la de ayer no cayó']) { nuevo(1); chk(escribe(t) === null, '"' + t + '" sigue como siempre'); }
{ nuevo(0); let r = principal({ remoteJid: OTRO, remoteJidAlt: OTRO, fromMe: true, id: 'A5T9' }, { conversation: 'usemos la de ayer' }); chk(r[0].json.accionPausa === 'pausar', 'en el chat de otro cliente no es nada'); }
{ nuevo(0); const lun = todos(); dia(1); const mar = todos(), otra = orden(hojaBase, semana).find(x => x !== lun && x !== mar), m0 = hojaBase.find(x => x.n.replace(/ /g, '') === otra); const s = escribe('usemos la que termina en ' + otra.slice(-4));
  chk(hojaBase.filter(x => semana(x) && x.n.replace(/ /g, '').endsWith(otra.slice(-4))).length > 1 ? /cuentas así/.test(s[0].text) && s.length === 1 : listo(s, otra), 'varias que coinciden: pregunta cual', JSON.stringify(s)); }
{ nuevo(0); const lun = todos(); dia(1); const s = escribe('usemos la de Banco Dos'); chk(!s || /No encontré|Listo|cuentas así|ya es/.test(s[0].text), 'por nombre: contesta algo claro', JSON.stringify(s)); const p = escribe('usemos la mutualista'); chk(listo(p, '3300111222') || /ya es la cuenta de hoy/.test(p[0].text), 'por banco con una sola: la pone', JSON.stringify(p));
  const z = escribe('usemos la de Zutano'); chk(z.length === 1 && /No encontré/.test(z[0].text), 'un titular que no esta: no cambia nada', JSON.stringify(z)); const v2 = escribe('usemos la de Ana'); chk(v2.length === 1 && /cuentas así/.test(v2[0].text), 'un titular con varias: pregunta cual', JSON.stringify(v2)); }
{ const o = nuevo(3); const jue = todos(); dia(4); const vie = todos(), s = escribe('usemos la de ayer'); chk(s.length === 2 && s[0].number === JID && /Guayaquil o Pichincha/.test(s[0].text) && s[1].number === AVISOS && todos() === vie && !redis.monedasJK && redis.turnoCuentasJK === LIM, 'viernes con la del jueves: no la pone, lo dice y avisa', JSON.stringify(s)); }
{ nuevo(4); const vie = todos(); dia(5); const sab = todos(), s = escribe('usemos la de ayer'); chk(listo(s, vie) && todos() === vie, 'sabado con la del viernes: la pone', JSON.stringify(s)); chk(ve(6) === vie, '   ...el domingo repite la que se uso el sabado', ve(6)); chk(ve(11) === sab, '   ...y el otro viernes va la que tocaba el sabado', ve(11) + ' ' + sab); }
{ const o = nuevo(3); const jue = todos(); dia(7); const lun2 = todos(); nuevo(4); dia(5); escribe('usemos la de ayer'); chk(ve(7) === lun2 && lun2 === o[(o.indexOf(jue) + 1) % o.length], 'repetir el sabado no mueve el orden de lunes a jueves'); }
{ nuevo(6); const dom = todos(); dia(7); const lu = todos(), s = escribe('usemos la de ayer'); chk(listo(s, dom) && ve(8) === lu, 'lunes con la del domingo: la pone, y el martes va la que tocaba el lunes', JSON.stringify(s)); }
{ const o = nuevo(0), lun = todos(); const s = reacciona(anota(pide()), '❌')(), n = num(s[1].text), i = o.indexOf(n); chk(n === o[(o.indexOf(lun) + 1) % 3] && ve(1) === o[(i + 1) % 3] && ve(2) === o[(i + 2) % 3], 'X: al otro dia va la que viene despues de la usada, no la repite', [lun, n, ve(1), ve(2)].join()); }
{ nuevo(0); const lun = todos(); let id = anota(pide()); reacciona(id, '❌')(); reacciona(ultima(), '❌')(); chk(ve(1) === lun, 'dos X en un dia: al otro dia tambien sigue despues de la usada'); }
{ nuevo(0); const lun = todos(); dia(1); const mar = todos(); escribe('usemos la de ayer'); delete redis.turnoCuentasJK; redis.monedasJK = undefined; dia(2); chk(todos() === mar, 'si se borra lo guardado queda lo anotado el 29/12 (mañana sale la que tocaba)'); }
for (const malo of ['{malo', '[]', '5', '{"corr":5}', '{"corr":{"2026-12-28":"x","hola":3,"2026-12-29":0}}']) { nuevo(2); const bien = todos(); redis.turnoCuentasJK = malo; const conSeed = malo.includes('hola') ? bien : (() => { delete redis.turnoCuentasJK; const t = todos(); redis.turnoCuentasJK = malo; return t; })(); chk(todos() === conSeed, 'guardado dañado (' + malo + '): el turno normal', todos()); }
{ nuevo(0); const lun = todos(); dia(1); turnoLee = 'mal'; const g = redis.turnoCuentasJK, s = escribe('usemos la de ayer'); chk(redis.turnoCuentasJK === g && s.length > 0 && !s.some(x => /Mañana sigue el orden/.test(x.text) && !redis.monedasJK), 'si no se puede leer el turno no se escribe encima', JSON.stringify(s)); }
for (const [q, f0] of [['Google', () => { google = 'error'; }], ['leer Redis', () => { redisLee = 'mal'; }], ['escribir Redis', () => { redisEscribe = 'mal'; }]]) { nuevo(1); f0(); const s = escribe('usemos la de ayer'); chk(s.length >= 1 && s[0].number === JID && /No pude cambiar/.test(s[0].text) && !redis.monedasJK && redis.turnoCuentasJK === LIM, 'falla ' + q + ': no dice que cambio', JSON.stringify(s)); }
{ nuevo(0); const lun = todos(); hoja = aCsv(hojaBase); redis['cuentaUsadaMayor:2026-12-28'] = 'banco uno ahorro|1100111222'; dia(1); const s = escribe('usemos la de ayer'); chk(listo(s, '1100111222'), 'la de ayer es la que se le paso a ella, aunque hoy cambien la hoja', JSON.stringify(s)); }
{ nuevo(0); dia(1); redis['cuentaUsadaMayor:2026-12-28'] = 'banco apagado|9900111222'; const s = escribe('usemos la de ayer'); chk(s.length === 2 && /ya no está disponible/.test(s[0].text) && s[1].number === AVISOS && !redis.monedasJK, 'si la de ayer ya esta en NO: lo dice y avisa', JSON.stringify(s)); }
{ limpio(); dia(0); const c = { Pais: 'Ecuador', Metodo: 'Banco Dos Ahorro', Datos: HOY }; const datos = { 'Cuando lo Llama el Bot': [{ json: { body: { data: { key: { remoteJid: JID } } } } }], 'Code in JavaScript': [{ json: { modo: 'mayor', cuentas: [c] } }], 'Separar Respuesta': [{ json: { output: HOY } }] };
  const r = new Function('$', '$input', js(IA, 'Cuenta para Verificar'))(n => ({ first: () => datos[n][0], all: () => datos[n] }), { all: () => [{ json: { key: { id: '3EB0U' } } }] }); chk(r.length === 2 && r[1].json.clave === 'cuentaUsadaMayor:2026-12-28' && r[1].json.valor === 'banco dos ahorro|2200111222', 'al pasarle la cuenta queda anotada como la usada ese dia', JSON.stringify(r)); }
// "hoy pasa la..." en el grupo de ordenes
const AV = leer('workflow_avisos_cuentas.json'), AFn = Object.getPrototypeOf(async function(){}).constructor, sinB = s => s;
const ordena = async texto => { const T = { 'Redis Leer Monedas': [{ monedas: redis.monedasJK }], 'Redis Leer Turno Cuentas': [turnoLee === 'bien' ? { turno: redis.turnoCuentasJK } : { error: 'x' }], 'Redis Leer Cuenta de Ayer': [{ usada: null }], 'Consultar Cuentas': [{ data: hoja }], 'Consultar Tasas': [{ data: '' }], 'Pedidos de Moneda': [{}] };
  const cor = async (n, e) => (await new AFn('$input', '$', '$getWorkflowStaticData', nodo(AV, n).parameters.jsCode)({ first: () => ({ json: e }), all: () => [{ json: e }] }, k => { if (!T[k]) throw new Error('no corrio ' + k); const i = T[k].map(json => ({ json })); return { first: () => i[0], all: () => i }; }, () => ({})) || []).map(i => i.json);
  T['Entender Pedido'] = await cor('Entender Pedido', { texto, msgId: 'M1', jid: AVISOS }); const r = (await cor('Armar Respuesta', {}))[0]; if (r.guardar) redis.monedasJK = r.guardar; if (r.guardarTurno) redis.turnoCuentasJK = r.guardarTurno; return r; };
{ nuevo(0); const lun = todos(), m0 = hojaBase.find(x => x.n.replace(/ /g, '') === lun); dia(1); const mar = todos(); chk((await ordena('hoy pasa la que termina en ' + lun)).guardarTurno && todos() === lun, '"hoy pasa la..." en ordenes, que resulta ser la de ayer');
  chk(JSON.parse(redis.turnoCuentasJK).corr['2026-12-29'] === 1 && ve(2) === mar, '   ...cuenta como repetir: mañana va la que tocaba hoy', redis.turnoCuentasJK);
  dia(1); redis.monedasJK = JSON.stringify({ dia: '2026-12-29', m: {}, cuentas: { ecuador: { id: 'x' } } }); const q = await ordena('hoy pasa la que toca'); chk(q.guardar && JSON.parse(redis.turnoCuentasJK).corr['2026-12-29'] === 0 && todos() === mar && ve(2) !== mar, '"hoy pasa la que toca" ese mismo dia lo borra: mañana sigue la otra', redis.turnoCuentasJK); }
{ const o = nuevo(0), lun = todos(); dia(1); const mar = todos(), otra = o.find(x => x !== lun && x !== mar), r = await ordena('hoy pasa la que termina en ' + otra); chk(todos() === otra && JSON.parse(redis.turnoCuentasJK).corr['2026-12-29'] === 0 && !/misma de ayer/.test(r.texto), 'otra cualquiera a mano: no atrasa nada', r.texto); }
{ nuevo(0); const lun = todos(); dia(1); turnoLee = 'mal'; const r = await ordena('hoy pasa la que termina en ' + lun); chk(r.guardar && !r.guardarTurno, 'si no se puede leer el turno, pone la cuenta y no escribe encima del turno'); turnoLee = 'bien'; }
{ nuevo(0); const id = Object.keys(JSON.parse((await ordena('hoy pasa la mutualista')).guardar)); const v0 = JSON.parse(redis.monedasJK); reacciona(anota(pide()), '❌')(); chk(todos() !== '3300111222' && JSON.parse(redis.turnoCuentasJK).corr['2026-12-28'] !== undefined, 'X a una puesta a mano: sigue la otra y queda anotado'); }
{ const PO = leer('workflow_poner_cuenta_hoy.json'), F2 = hojaBase.map((x, i) => ({ row_number: i + 2, Pais: x.pais, Metodo: x.metodo, Disponible: x.si, Datos: enHoja(x.n), Notas: '', Tipo: x.tipo }));
  const fila2 = () => F2.find(f => f.row_number === new Function('$', '$input', nodo(PO, 'Calcular Cambio').parameters.jsCode.replace(/\nconst filas = \$input[\s\S]*$/, '\nreturn filaDeHoy($input);'))(() => ({ first: () => ({ json: { turno: redis.turnoCuentasJK } }) }), F2)); let bien = true;
  for (const t of [LIM, JSON.stringify({ corr: { '2026-12-28': 1, '2026-12-29': 1 } }), JSON.stringify({ corr: { '2026-12-30': -1, '2027-01-02': 1 }, fijas: { '2027-01-02': 'banco pichincha corriente|7711222333' } })]) for (let d = 0; d < 21; d++){ limpio(); redis.turnoCuentasJK = t; dia(d); if (num(fila2().Datos) !== todos()) bien = 'dia ' + d + ' ' + num(fila2().Datos) + ' ' + todos(); }
  chk(bien === true, '21 dias con dias repetidos: todos los bots y "Poner la cuenta de Ecuador" dan la misma', bien); }
{ limpio(); delete redis.turnoCuentasJK; dia(5); const a = cliente('detal'); redis.turnoCuentasJK = JSON.stringify({ corr: { '2026-12-28': 5 } }); chk(a === cliente('detal'), 'el detal no cambia'); }
for (const w of [OP, IA, AV, MAY]) { const g = nodo(w, 'Redis Leer Turno Cuentas'); chk(g.parameters.key === 'turnoCuentasJK' && g.parameters.propertyName === 'turno' && g.onError === 'continueRegularOutput' && g.alwaysOutputData === true, w.name + ': lee el turno y si Redis falla sigue'); }
for (const w of [OP, AV]) { const g = nodo(w, 'Redis Guardar Turno').parameters; chk(g.key === 'turnoCuentasJK' && !g.expire, w.name + ': el turno se guarda sin vencimiento'); }

reloj = LUN;

console.log('=== conexiones ===');
{ const c = nodo(OP, 'Decidir Cuenta Verificada').parameters.jsCode.replace(/\r/g, ''), i = c.indexOf('// ===== CUENTAS con ROTACION DIARIA'), b = c.slice(i, c.indexOf('\n  return { ok: cuentasBuenas', i)).replace(' gruposHoy[k] = { lista: arr, idx };', '').trimEnd();
  chk(b.length > 5000 && bloqueIA.includes(b), 'el reparto es el mismo del bot, copiado y no reescrito'); }
const reglasEn = (w, n) => nodo(w, n).parameters.jsCode.replace(/\r/g, '').includes(REGLAS);
chk(reglasEn(IA, 'Cuenta para Verificar') && reglasEn(BOT, 'Solo Estos Numeros') && reglasEn(OP, 'Evaluar Cuenta Verificada') && reglasEn(OP, 'Decidir Cuenta Verificada'), 'los tres llevan las mismas reglas');
chk(sale(IA, 'Enviar texto a WhatsApp').join() === 'Cuenta para Verificar,Detectar Cuenta Ecuador' && sale(IA, 'Cuenta para Verificar').join() === 'Redis Guardar Cuenta Verificar', 'la cuenta se anota y el aviso de Ecuador sigue igual');
const salida = (w, r, k) => nodo(w, r).parameters.rules.values.findIndex(v => v.outputKey === k);
chk(salida(BOT, 'Router Pausa', 'cuentaVentas') === 12 && sale(BOT, 'Router Pausa', 12).join() === 'Ejecutar Operadoras' && sale(BOT, 'Router Pausa', 11).join() === 'Ejecutar Operadoras', 'Router Pausa: salida 12 nueva y la 11 (efectivo) igual', sale(BOT, 'Router Pausa', 12) + ' / ' + salida(BOT, 'Router Pausa', 'cuentaVentas'));
chk(salida(OP, 'Router Operadoras', 'cuentaVentas') === 4 && sale(OP, 'Router Operadoras', 3).join() === 'Redis Leer Efectivo Pendiente,Redis Leer Foto Deposito', 'Router Operadoras: salida 4 nueva y la 3 (efectivo y deposito) igual');
chk(!nodo(OP, 'Pasar Cuenta a VENTAS MAYOR').retryOnFail && nodo(OP, 'Esperar 20s la Cuenta').parameters.amount === 20, 'el envio al grupo no se reintenta solo; espera 20 segundos');
for (const [q, w] of [['operadoras', OP], ['IA', IA], ['bot', BOT]]) chk(new Set(w.nodes.map(x => x.id)).size === w.nodes.length && new Set(w.nodes.map(x => x.name)).size === w.nodes.length, q + ': sin ids ni nombres repetidos');
chk(new Set(OP.nodes.map(x => x.position.join())).size === OP.nodes.length && OP.nodes.every(x => x.position.every(Number.isFinite)), 'operadoras: ningun nodo encima de otro y las posiciones son numeros');
chk(cual('🏦1) 2200-111-222') === '2200111222', 'el numero de la cuenta con guiones');
console.log(f ? 'FALLARON ' + f : 'TODO OK'); process.exit(f ? 1 : 0);
