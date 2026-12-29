// 28/12 (Kelvin): Carolina le pone un emoji a la cuenta que le paso el bot y esa misma cuenta sale a VENTAS MAYOR; solo la X = no sirve, y pasa a la que sigue en la hoja.
// Datos INVENTADOS (el telefono de Carolina se cambia por uno de mentira). Correr con:  node test_cuenta_ventas.mjs
import { readFileSync } from 'fs';
const leer = f => JSON.parse(readFileSync(f, 'utf8').replace(/^\uFEFF/, ''));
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
let hoja = '', google = 'bien', redisLee = 'bien', redisEscribe = 'bien', aCarolina = 'bien';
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
const reacciona = (stanzaId, emoji, quien = 'Carolina') => {
  const datos = { 'Cuando lo Llama el Bot': { accionPausa: 'cuentaVentas', stanzaId, emoji, idReaccion: 'R' + reloj, quien, jid: JID } };
  const $ = n => { if (!(n in datos)) throw new Error('nodo no ejecutado ' + n); return { first: () => ({ json: datos[n] }) }; };
  let varios = null;   // cuando un nodo saca mas de un renglon, el envio sale una vez por cada uno
  const paso = (n, entra) => {
    const x = nodo(OP, n), p = x.parameters; let r, rama = 0;
    if (x.type.endsWith('.code')) { const s = new Function('$', '$input', js(OP, n))($, { first: () => ({ json: entra }) }); if (!s.length) return null; r = s[0].json; varios = s.length > 1 ? s.map(z => z.json) : null; }
    else if (x.type.endsWith('.if')) { r = entra; rama = ev(p.conditions.boolean[0].value1, $, entra) === p.conditions.boolean[0].value2 ? 0 : 1; }
    else if (x.type.endsWith('.wait')) return { espera: true, r: entra, sig: sale(OP, n) };
    else if (x.type.endsWith('.redis')) {
      const k = ev(p.key, $, entra);
      if (p.operation === 'get') r = k === 'monedasJK' && redisLee !== 'bien' ? { error: 'x' } : { [p.propertyName]: redis[k] ?? null };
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
const limpio = () => { redis = {}; for (const k in vence) delete vence[k]; caido = false; whatsapp = google = redisLee = redisEscribe = aCarolina = 'bien'; hoja = aCsv(hojaBase); return pasaCuenta(['Te paso la cuenta 👇', HOY]).ids; };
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
const mayorDa = () => (n => n && num(n.Datos))(new Function('csv', 'red', js(OP, 'Decidir Cuenta Verificada').split('// Pasaron 20 segundos')[0] + '\nreturn cuentasDelMayorJK(csv, red).ecuador;')(hoja, redis.monedasJK));
// lo que les da a los clientes: el bloque de los OTROS bots, tal como estan construidos (chat privado de mayorista y grupos del mayor)
const parte = (w, n, extra) => { const c = nodo(w, n).parameters.jsCode.replace(/\r/g, ''), p = c.indexOf('function parseCSV(text){'), i = c.indexOf('// ===== CUENTAS con ROTACION DIARIA');
  return c.slice(p, c.indexOf('\n}\n', p) + 3) + c.slice(i, c.indexOf('// ===== PERFIL DEL CLIENTE', i)); };
const bloqueIA = parte(IA, 'Code in JavaScript');
const cliente = modo => { const r = new Function('$', 'modo', 'const memoria = {}, respaldo = {}, HORAS_RESPALDO_CUENTAS = 0, copiaVigente = () => false;\n' + bloqueIA + '\nreturn cuentas;')(n => ({ first: () => ({ json: n === 'Redis Leer Monedas' ? { monedas: redis.monedasJK } : { data: hoja } }) }), modo).find(c => c.Pais === 'Ecuador'); return r && num(r.Datos); };
const MAY = JSON.parse(readFileSync('workflow_mayor.json', 'utf8').replace(/^\uFEFF/, '')), cm = nodo(MAY, 'Decidir Publicacion').parameters.jsCode.replace(/\r/g, ''), iM = cm.indexOf('function cuentaHoyDe(pais){'), fM = cm.indexOf('\n}\n', cm.indexOf("return c ? String(c.Datos || '')", iM)) + 3;
const enGrupo = () => num(new Function('$', cm.slice(iM, fM) + "\nreturn cuentaHoyDe('ecuador');")(n => ({ first: () => ({ json: n === 'Leer Tasas' ? { data: hoja } : { monedas: redis.monedasJK } }) })));
const pide = n => { const t = n; return new Function('csv', 'red', js(OP, 'Decidir Cuenta Verificada').split('// Pasaron 20 segundos')[0] + '\nreturn cuentasDelMayorJK(csv, red).ecuador.Datos;')(hoja, redis.monedasJK); };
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
