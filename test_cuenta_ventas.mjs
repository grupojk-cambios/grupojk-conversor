// 28/12 (Kelvin): Carolina le pone un emoji a la cuenta que le paso el bot y esa misma cuenta sale a VENTAS MAYOR; solo la X = no.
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
const ev = (expr, $, $json) => new Function('$', '$json', 'return (' + String(expr).replace(/^=\{\{/, '').replace(/\}\}$/, '') + ');')($, $json);
let reloj = Date.UTC(2026, 11, 28, 14, 5); Date.now = () => (reloj += 7);

// Redis de mentira. "caido" hace fallar el INCR; "whatsapp" decide que contesta el envio al grupo.
let redis = {}, caido = false, whatsapp = 'bien', mandados = [];
const sale = (w, k, i = 0) => (((w.connections[k] || {}).main || [])[i] || []).map(x => x.node);

console.log('=== lo que se anota al pasarle la cuenta ===');
const cuenta = (n, dia = 'lunes 28 de diciembre') => '*CUENTA AUTORIZADA USD*\n_Válida solo hoy, ' + dia + '_\n\n🏦1) ' + n + '\n*Banco Inventado Ahorro*\nC.I: 0911111111\n*Ana Prueba*\n\n*CONTACTANOS AL 0990000009*';
const HOY = cuenta('2200 111 222'), VIEJA = cuenta('3300444555');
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
  const paso = (n, entra) => {
    const x = nodo(OP, n), p = x.parameters; let r, rama = 0;
    if (x.type.endsWith('.code')) { const s = new Function('$', '$input', js(OP, n))($, { first: () => ({ json: entra }) }); if (!s.length) return null; r = s[0].json; }
    else if (x.type.endsWith('.if')) { r = entra; rama = ev(p.conditions.boolean[0].value1, $, entra) === p.conditions.boolean[0].value2 ? 0 : 1; }
    else if (x.type.endsWith('.wait')) return { espera: true, r: entra, sig: sale(OP, n) };
    else if (x.type.endsWith('.redis')) {
      const k = ev(p.key, $, entra);
      if (p.operation === 'get') r = { [p.propertyName]: redis[k] ?? null };
      else if (p.operation === 'set') { redis[k] = ev(p.value, $, entra); r = entra; }
      else if (p.operation === 'delete') { delete redis[k]; r = entra; }
      else if (caido) r = { error: 'Redis caido' };
      else { redis[k] = String(Number(redis[k] || 0) + 1); r = { [k]: Number(redis[k]) }; }
    } else {
      const c = JSON.parse(ev(p.jsonBody, $, entra));
      if (c.number === VENTAS && whatsapp !== 'bien') r = whatsapp === 'error' ? { error: 'timeout' } : {};
      else { mandados.push(c); r = { key: { id: '3EB0Z' } }; }
    }
    datos[n] = r; return { r, sig: sale(OP, n, rama) };
  };
  const camina = (n, entra) => { for (;;) { const s = paso(n, entra); if (!s) return null; if (s.espera) return () => camina(s.sig[0], s.r); if (!s.sig.length) return null; if (s.sig.length > 1) throw new Error('rama doble en ' + n); n = s.sig[0]; entra = s.r; } };
  const sigue = camina(sale(OP, 'Router Operadoras', 4)[0], datos['Cuando lo Llama el Bot']);
  return () => { mandados = []; if (sigue) sigue(); return mandados; };
};
const limpio = () => { redis = {}; caido = false; whatsapp = 'bien'; return pasaCuenta(['Te paso la cuenta 👇', HOY]).ids; };
const paso = s => s.length === 2 && s[0].number === VENTAS && s[0].text === HOY && s[1].number === JID && s[1].text === 'Listo, ya la pasé ✅';
for (const e of TODOS) { const [, id] = limpio(); const s = reacciona(id, e)(); chk(paso(s), e + ' -> la misma cuenta a VENTAS MAYOR y "Listo, ya la pasé ✅"', JSON.stringify(s)); }
for (const e of ['❌', '✖️', '✖', '❎', '🚫', '⛔']) { const [, id] = limpio(); const s = reacciona(id, e)(); chk(esX(e) && s.length === 1 && s[0].number === AVISOS && /no va\. No la pasé/.test(s[0].text), e + ' -> no sale; se avisa en el grupo de avisos', JSON.stringify(s)); }
{ const [, id] = limpio(); const a = reacciona(id, '❌'), b = reacciona(id, '👍'); const s1 = a(), s2 = b(); chk(!s1.length && paso(s2), 'X corregida antes de 20 segundos: sale, sin aviso', JSON.stringify([s1, s2])); }
{ const [, id] = limpio(); const a = reacciona(id, '👍'), b = reacciona(id, '❌'); const s1 = a(), s2 = b(); chk(!s1.length && s2.length === 1 && s2[0].number === AVISOS, '👍 cambiado por X a tiempo: no sale', JSON.stringify([s1, s2])); }
{ const [, id] = limpio(); const a = reacciona(id, '👍'), b = reacciona(id, ''); chk(!a().length && !b().length, 'quita el emoji a tiempo: no sale nada'); }
{ const [, id] = limpio(); const a = reacciona(id, '👍'), b = reacciona(id, '❤️'); chk(!a().length && paso(b()), 'dos emojis seguidos: sale una sola vez'); chk(!reacciona(id, '👌')().length, 'otro emoji mas tarde: no se repite'); chk(!reacciona(id, '')().length, 'quitarlo despues: nada');
  const s = reacciona(id, '❌')(); chk(s.length === 1 && s[0].number === AVISOS && /ya había salido/.test(s[0].text), 'X cuando ya salio: se dice que hay que borrarla alla', JSON.stringify(s)); chk(!reacciona(id, '✖️')().length, 'la misma X otra vez: no se repite el aviso'); }
{ limpio(); const a = pasaCuenta([HOY]).ids[0], b = pasaCuenta([HOY]).ids[0]; chk(paso(reacciona(a, '👍')()) && !reacciona(b, '👍')().length, 'la pide dos veces y marca las dos: sale una sola vez ese dia');
  redis = {}; const c = pasaCuenta([HOY]).ids[0], d = pasaCuenta([HOY]).ids[0], x = reacciona(c, '👍', 'Carolina'), y = reacciona(d, '👍', 'Kelvin'); chk(paso(x()) && !y().length, 'Carolina y Kelvin a la vez: una sola'); }
{ const [, id] = limpio(); reloj += 86400000; const s = reacciona(id, '👍')(); chk(s.length === 1 && s[0].number === JID && /otro día/.test(s[0].text), 'cuenta de ayer: no sale y se lo dice', JSON.stringify(s)); reloj -= 86400000; }
{ limpio(); const id = pasaCuenta([HOY], { modo: 'detal' }).ids[0]; const s = reacciona(id, '👍')(); chk(s.length === 1 && s[0].number === JID && /modo mayor/.test(s[0].text), 'cuenta del detal: no sale y le dice que escriba "modo mayor"', JSON.stringify(s)); }
{ limpio(); const id = pasaCuenta([VIEJA]).ids[0]; const s = reacciona(id, '👍')(); chk(s.length === 1 && s[0].number === JID && /no es la cuenta que toca hoy/.test(s[0].text), 'una cuenta que no toca hoy: no sale'); }
{ const [saludo] = limpio(); chk(!reacciona(saludo, '👍')().length && !reacciona('3EB0OTRO', '👍')().length, 'emoji a otro mensaje del bot: nada'); }
for (const w of ['error', 'vacio']) { const [, id] = limpio(); whatsapp = w; const s = reacciona(id, '👍')(); chk(s.length === 1 && s[0].number === JID && /No pude confirmar/.test(s[0].text), 'falla el envio (' + w + '): no se le dice que se paso', JSON.stringify(s));
  whatsapp = 'bien'; chk(paso(reacciona(id, '👌')()), '... y con otro emoji se intenta de nuevo'); }
{ const [, id] = limpio(); caido = true; const s = reacciona(id, '👍')(); chk(s.length === 1 && s[0].number === JID, 'si Redis no puede marcarla: no sale y se le dice', JSON.stringify(s)); }

console.log('=== conexiones ===');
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
