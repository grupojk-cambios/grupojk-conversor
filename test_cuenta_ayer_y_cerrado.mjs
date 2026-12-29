// 29/12 (Kelvin): 1) "usemos la cuenta de ayer" en el grupo de ordenes; 2) un dia CERRADO a Carolina no se le da la cuenta ni su emoji la manda.
// Usa el codigo YA CONSTRUIDO. Datos INVENTADOS (el telefono de Carolina se cambia por uno de mentira). Correr con:  node test_cuenta_ayer_y_cerrado.mjs
import { readFileSync } from 'fs';
const leer = f => readFileSync(f, 'utf8').replace(/^\uFEFF/, '').replace(/\r/g, '');
const wf = f => JSON.parse(leer('workflow_' + f + '.json')), js = (w, n) => w.nodes.find(x => x.name === n).parameters.jsCode.replace(/\r/g, '');
const AV = wf('avisos_cuentas'), OP = wf('operadoras'), IA = wf('ia_atencion'), BOT = wf('bot_whatsapp_v12');
let f = 0; const chk = (c, t, d = '') => { if (!c) f++; console.log('  ' + (c ? 'OK   ' : 'FALLO') + ' ' + t + (c ? '' : ' -> ' + d)); };
const REGLAS = leer('cuenta_ventas_mayor.js').trimEnd(), COMUN = leer('cuenta_hoy_jk.js').trimEnd();
const { huella, real } = new Function(REGLAS + '\nreturn { huella: huellaJK, real: HUELLA_CAROLINA };')();
const JID = '593990000001@s.whatsapp.net', OTRO = '593990000002@s.whatsapp.net', AVISOS = '120363413942097019@g.us';
const deMentira = c => c.split(real).join(huella('593990000001'));
const Real = Date, AF = Object.getPrototypeOf(async function(){}).constructor;
let ahora = 0; const pon = (d, h = 15) => { ahora = Real.parse(d + 'T00:00:00Z') + h * 3600000; };
const Reloj = class extends Real { constructor(...a){ if (a.length) super(...a); else super(ahora); } static now(){ return ahora; } };

console.log('=== 1) Que se entiende en el grupo de ordenes ===');
const pide = new Function(leer('disponibilidad_jk.js') + '\n' + COMUN + '\nreturn pideAyerOrdenesJK;')();
const corto = r => !r ? 'nada' : r.duda ? 'duda' : 'ayer';
for (const t of ['Usemos la cuenta de ayer', 'usemos la de ayer', 'La misma de ayer', 'pasa la de ayer', 'Hoy pasa la de ayer', 'hoy pasa la cuenta de ayer', 'bot, usa la misma cuenta de ayer por favor', 'Esta no, usemos la de ayer que le cayó poco', 'no, usemos la de ayer',
  'hoy la misma de ayer', 'hoy la de ayer', 'pasa hoy la de ayer', 'repite la de ayer', 'sigamos con la de ayer', 'vamos a usar la cuenta de ayer hoy', 'la cuenta de hoy es la misma de ayer', 'cambia la cuenta de hoy por la de ayer', 'usemos la cuenta de ayer para el mayor', 'Usemos la cuenta de ayer.'])
  chk(corto(pide(t)) === 'ayer', '"' + t + '"', corto(pide(t)));
for (const t of ['¿cuál fue la cuenta de ayer?', 'cuál fue la cuenta de ayer', '¿qué tasa pasamos ayer?', 'que tasa pasamos ayer', 'usemos la de ayer?', 'la cuenta de ayer', 'la de ayer', 'pásame la cuenta de ayer', 'dame la de ayer', 'ya pasé la de ayer', 'pasé la de ayer', 'ayer usamos la internacional',
  'esa era la de ayer', 'esa es la de ayer, hoy toca otra', 'usemos la tasa de ayer', 'usa la misma tasa de ayer', 'usemos la de ayer al detal', 'usemos la cuenta de ayer de Colombia', 'el cliente dice que pasa la de ayer', 'Juan debe la de ayer', 'a la cuenta de ayer le cayó poco', 'cuánto cayó en la cuenta de ayer', 'pasa el RST de ayer', 'hoy pasa la que toca'])
  chk(!pide(t), '"' + t + '" -> no es esto', corto(pide(t)));
chk(corto(pide('no usemos la de ayer')) === 'duda' && corto(pide('hoy no pases la cuenta de ayer')) === 'duda', '"no usemos la de ayer": pregunta');
chk(!pide('la misma de ayer', 'Tasa Colombia mayor: 3900') && pide('la misma de ayer', '*CUENTA AUTORIZADA USD*') && pide('usemos la misma cuenta de ayer', 'otra cosa'), 'citando una tasa, "la misma de ayer" no es la cuenta');

console.log('=== 2) Lo que hace en ordenes ===');
const datos = n => '*CUENTA AUTORIZADA USD*\n\n🏦1) ' + n + '\n*Banco*\nCédula: 0900000001\n*Ana Prueba*';
const filas = [['Banco Uno', '10000001'], ['Banco Dos', '10000002'], ['Banco Tres', '10000003'], ['Banco Pichincha', '20000001'], ['Banco Guayaquil', '20000002'], ['Banco Uno', '30000001', 'DETAL']];
const csv = (no = '') => 'Pais,Metodo,Disponible,Datos,Notas,Tipo\n' + filas.map(([m, n, t]) => ['Ecuador', m, n === no ? 'NO' : 'SI', '"' + datos(n) + '"', '', t || 'MAYOR'].join(',')).join('\n');
const idDe = n => filas.find(x => x[1] === n)[0].toLowerCase() + '|' + n;
const num = t => (/\b[123]0000\d{3}\b/.exec(String(t || '')) || [''])[0];
let red = {};      // Redis de mentira
const nodos = (extra, no) => n => { const j = n in extra ? extra[n] : n === 'Redis Leer Monedas' ? { monedas: red.monedas ?? null } : n === 'Redis Leer Turno Cuentas' ? (red.falla ? { error: 'x' } : { turno: red.turno ?? null }) : n === 'Redis Leer Cuenta de Ayer' ? { usada: red.usada ?? null } : { data: csv(no) };
  return { first: () => ({ json: j }), all: () => [{ json: j }], item: { json: j } }; };
const correr = async (codigo, extra, entra = {}, no) => (await new AF('$', '$input', 'Date', '$getWorkflowStaticData', codigo)(nodos(extra, no), { first: () => ({ json: entra }), all: () => [{ json: entra }] }, Reloj, () => ({}))).map(x => x.json);
const ordenes = async (texto, { no, audio = false } = {}) => { const e = (await correr(js(AV, 'Entender Pedido'), {}, { texto, msgId: 'M1', jid: 'g', ordenes: true, audio }))[0]; if (!e) return { nada: true };
  const r = (await correr(js(AV, 'Armar Respuesta'), { 'Entender Pedido': e, 'Pedidos de Moneda': {}, 'Historial de Tasas': {} }, {}, no))[0]; if (r.guardar) red.monedas = r.guardar; if (r.guardarTurno) red.turno = r.guardarTurno; return Object.assign({ pedido: e.pedido }, r); };
const hoyDa = async () => num((await ordenes('cuenta Ecuador mayor')).texto);
// el lunes 11/1 se uso A; el martes tocaria B y el miercoles C
red = {}; pon('2027-01-11'); const A = await hoyDa(); pon('2027-01-12'); const B = await hoyDa(); pon('2027-01-13'); const C = await hoyDa();
chk(new Set([A, B, C]).size === 3, 'tres dias, tres cuentas (si no, esta prueba no prueba nada)', [A, B, C].join());
for (const t of ['Usemos la cuenta de ayer', 'usemos la de ayer', 'la misma de ayer', 'pasa la de ayer', 'hoy pasa la cuenta de ayer']){ red = { usada: idDe(A) }; pon('2027-01-12'); const r = await ordenes(t);
  chk(/Anotado ✅/.test(r.texto) && r.texto.includes(A.slice(-4)) && /Mañana sigue el orden/.test(r.texto) && await hoyDa() === A, '"' + t + '": queda la de ayer', JSON.stringify(r));
  const v = JSON.parse(red.turno); chk(v.corr['2027-01-12'] === 1 && v.fijas['2027-01-12'] === idDe(A), '   ...y queda guardada como la usada hoy'); pon('2027-01-13'); chk(await hoyDa() === B, '   ...mañana va la que tocaba hoy'); }
{ const antes = red.turno; pon('2027-01-12'); const r = await ordenes('usemos la cuenta de ayer'); chk(/Esa ya es la cuenta de hoy/.test(r.texto) && red.turno === antes, 'repetirlo: solo confirma, el turno no corre otra vez', JSON.stringify(r)); pon('2027-01-13'); chk(await hoyDa() === B, '   ...mañana sigue tocando la misma'); }
{ red = { usada: idDe(A) }; pon('2027-01-12'); await ordenes('hoy pasa la que termina en ' + A.slice(-4)); red.turno = null; const r = await ordenes('usemos la de ayer'); chk(/Esa ya es/.test(r.texto) && JSON.parse(red.turno).corr['2027-01-12'] === 1, 'puesta pero sin anotar en el turno: al confirmarla queda anotada', JSON.stringify(r)); }
{ red = { monedas: JSON.stringify({ dia: '2027-01-12', m: { ZELLE: { e: 'no' } } }), usada: idDe(A) }; pon('2027-01-12'); await ordenes('usemos la de ayer'); chk(JSON.parse(red.monedas).m.ZELLE.e === 'no', 'no borra las monedas anotadas'); }
{ red = {}; pon('2027-01-12'); const r = await ordenes('usemos la de ayer'); chk(!r.guardar && !r.guardarTurno && /No tengo anotada/.test(r.texto) && /banco y titular/.test(r.texto), 'no hay guardada la de ayer: lo dice y pregunta', JSON.stringify(r)); }
{ red = { usada: idDe(A) }; const r = await ordenes('usemos la de ayer', { no: A }); chk(!r.guardar && /está en \*NO\*/.test(r.texto) && /banco y titular/.test(r.texto), 'la de ayer esta en NO: lo dice y pregunta', JSON.stringify(r)); }
{ red = { usada: 'banco borrado|99999999' }; const r = await ordenes('usemos la de ayer'); chk(!r.guardar && /ya no está/.test(r.texto), 'la de ayer ya no esta en la hoja', JSON.stringify(r)); }
{ red = { falla: true }; const r = await ordenes('usemos la de ayer'); chk(!r.guardar && /otra vez/.test(r.texto), 'si Redis falla, no cambia nada', JSON.stringify(r)); }
{ pon('2027-01-14'); red = { turno: JSON.stringify({ corr: {}, fijas: { '2027-01-14': idDe('10000001') } }) }; pon('2027-01-15'); const r = await ordenes('usemos la de ayer'); chk(r.guardar && /fin de semana/.test(r.texto) && await hoyDa() === '10000001', 'viernes con una que no es Guayaquil ni Pichincha: la pone y lo avisa', JSON.stringify(r)); }
{ red = { turno: JSON.stringify({ corr: {}, fijas: { '2026-12-31': idDe('10000002') } }) }; pon('2027-01-04'); await ordenes('usemos la de ayer'); chk(await hoyDa() === '10000002', 'lunes 4 de enero: la de ayer es la del jueves 31'); }
for (const t of ['¿cuál fue la cuenta de ayer?', 'pásame la cuenta de ayer', '¿qué tasa pasamos ayer?', 'no usemos la de ayer']){ red = { usada: idDe(A) }; pon('2027-01-12'); const e = (await correr(js(AV, 'Entender Pedido'), {}, { texto: t, msgId: 'M', jid: 'g', ordenes: true }))[0] || {}; chk(e.pedido !== 'cuenta_hoy', '"' + t + '" no cambia la cuenta', JSON.stringify(e).slice(0, 200)); }

console.log('=== 3) Dia cerrado: lo que se le contesta a Carolina ===');
const conSello = n => datos(n).replace('USD*', 'USD*\n_Válida solo hoy_');
const privado = async (output, { jid = JID, noLabora = true, da = '20000001', recalcular = false } = {}) => (await correr(deMentira(js(IA, 'Respuesta Final')), { 'Cuando lo Llama el Bot': { body: { data: { key: { remoteJid: jid } } } }, 'Revisar Operacion': { noLabora, cuandoAbre: 'el lunes 4 de enero a partir de las 9:00 am' },
  'Code in JavaScript': { modo: 'mayor', cuentas: [{ Pais: 'Ecuador', Metodo: 'x', Datos: conSello(da) }] } }, { output, recalcular }))[0].output;
const CERRADO = 'Hoy está cerrado, así que hoy no paso ninguna cuenta. Abrimos el lunes 4 de enero a partir de las 9:00 am 🙏', dicha = n => JSON.stringify({ dia: '2027-01-02', m: {}, cuentas: { ecuador: { id: idDe(n) } } });
pon('2027-01-02'); red = {}; const con = 'Te paso la cuenta 👇\n' + conSello('20000001') + '\nEl depósito se procesa el lunes 👍';
chk(await privado(con) === CERRADO, 'cerrado: en vez de la cuenta, que esta cerrado y cuando abrimos', await privado(con));
chk(await privado('Un asesor te pasa la cuenta enseguida 🙏') === CERRADO, 'tampoco "un asesor te la pasa"');
chk(await privado('La cuenta es 20000001 a nombre de Ana Prueba') === CERRADO, 'ni el numero suelto');
chk(await privado('Hola 👋 ¿En qué puedo ayudarle hoy?') === 'Hola 👋 ¿En qué puedo ayudarle hoy?', 'lo que no es una cuenta sale igual');
chk(await privado(con, { jid: OTRO }) === con, 'a otro cliente se le da igual que siempre');
chk(await privado(con, { noLabora: false }) === con, 'un dia que se trabaja (a cualquier hora) se le da');
red = { monedas: dicha('20000001') }; chk(await privado(con) === con, 'si Kelvin la puso hoy, se le da', await privado(con));
red = { monedas: dicha('20000002') }; chk(await privado(con) === CERRADO, 'si puso otra, esta no');
red = { monedas: dicha('20000001').replace('2027-01-02', '2027-01-01') }; chk(await privado(con) === CERRADO, 'lo que puso ayer no vale hoy');
chk(js(IA, 'Revisar Operacion').includes('noLabora: hor.noLabora'), 'sale del horario de verdad');

console.log('=== 4) Dia cerrado: el emoji y lo que escribe ===');
const decide = (que, { quien = 'Carolina', n = '20000001', dia = '2027-01-02', pideX = { ayer: true } } = {}) => correr(deMentira(js(OP, 'Decidir Cuenta Verificada')), { 'Evaluar Cuenta Verificada': { id: 'R1', que, quien, jid: JID, pide: pideX, claveEnviada: 'k', cta: { dia, num: n, estado: 'vale', texto: conSello(n) } },
  'Redis Releer Marca Cuenta': { marcaV: JSON.stringify({ id: 'R1' }) }, 'Redis Leer Cuenta Enviada': { enviadaV: null } });
const solo = (r, rx) => r.length === 1 && r[0].number === JID && !r[0].pasar && !r[0].cambiar && /^Hoy está cerrado/.test(r[0].text) && /Abrimos el lunes 4 de enero a partir de las 9:00 am/.test(r[0].text) && rx.test(r[0].text);
red = {}; pon('2027-01-02'); let r = await decide('si'); chk(solo(r, /VENTAS MAYOR/), 'emoji: no sale y se lo explica', JSON.stringify(r));
r = await decide('si', { dia: '2026-12-31' }); chk(solo(r, /VENTAS MAYOR/), 'emoji a una cuenta de otro dia: lo mismo');
r = await decide('no'); chk(solo(r, /no cambié/), 'la X: no cambia nada', JSON.stringify(r));
r = await decide('pide'); chk(solo(r, /no cambié/), '"usemos la de ayer" escrito por Carolina: no cambia nada', JSON.stringify(r));
red = { usada: idDe('20000002') }; r = await decide('pide', { quien: 'Kelvin' }); chk(!/cerrado/.test(JSON.stringify(r)), 'si lo escribe Kelvin, si', JSON.stringify(r));
red = { monedas: dicha('20000001') }; r = await decide('si'); chk(r.length === 1 && r[0].pasar === true, 'la que Kelvin puso hoy si sale', JSON.stringify(r)); r = await decide('no'); chk(r[0].cambiar === true, '   ...y su X pasa a la siguiente', JSON.stringify(r));
red = { monedas: dicha('20000001').replace('2027-01-02', '2027-01-01') }; chk(solo(await decide('si'), /VENTAS MAYOR/), 'la puesta otro dia no cuenta');
red = {}; for (const [d, h, q] of [['2027-01-12', 11, 'laborable a las 6 am'], ['2027-01-13', 3, 'laborable a las 10 pm']]){ pon(d, h); const dia = new Real(ahora - 5 * 3600000).toISOString().slice(0, 10); const n = num((await correr(js(AV, 'Armar Respuesta'), { 'Entender Pedido': { pedido: 'cuenta', paises: ['ecuador'], modo: 'mayor', msgId: 'M', jid: 'g', texto: 'x' } }))[0].texto);
  r = await decide('si', { n, dia }); chk(r.length === 1 && r[0].pasar === true, q + ': sale como siempre', JSON.stringify(r)); }

console.log('=== 5) La misma regla en todos ===');
chk([[IA, 'Respuesta Final'], [IA, 'Cuenta para Verificar'], [OP, 'Evaluar Cuenta Verificada'], [OP, 'Decidir Cuenta Verificada'], [BOT, 'Solo Estos Numeros']].every(([w, n]) => js(w, n).includes(REGLAS)), 'cuenta_ventas_mayor.js');
chk([[AV, 'Entender Pedido'], [AV, 'Armar Respuesta'], [OP, 'Decidir Cuenta Verificada'], [BOT, 'Solo Estos Numeros']].every(([w, n]) => js(w, n).includes(COMUN)), 'cuenta_hoy_jk.js');
chk(js(OP, 'Decidir Cuenta Verificada').includes(leer('horario_jk.js').trimEnd()), 'horario_jk.js en Grupos de Operadoras');
console.log(f ? '\n' + f + ' FALLAS' : '\nTODO BIEN'); process.exit(f ? 1 : 0);
