// Prueba de "HOY PASA LA INTERNACIONAL DE DARIO" (Kelvin, 22/12): el equipo elige en avisos la cuenta del mayor de ese dia.
//   1) cuenta_hoy_jk.js: que se entiende y que no.   2) Avisos: la busca en la hoja, la anota o pregunta.
//   3) Avisos, el mayor y el bot de chats privados entregan esa cuenta ese dia, y al otro dia vuelve el turno.   4) Cableado.
// Todos los datos son INVENTADOS (el repo es publico).      Uso:  node test_cuenta_hoy.mjs
import { readFileSync } from 'fs';
const txt = f => readFileSync(f, 'utf8').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
const leer = f => JSON.parse(txt(f));
const wf = leer('workflow_avisos_cuentas.json'), may = leer('workflow_mayor.json'), ia = leer('workflow_ia_atencion.json'), bot = leer('workflow_bot_whatsapp_v12.json');
const code = (w, n) => w.nodes.find(x => x.name === n).parameters.jsCode.replace(/\r\n/g, '\n');
let fallos = 0;
const chk = (ok, que, det) => { if (!ok) fallos++; console.log('  ' + (ok ? 'OK   ' : 'FALLO') + ' ' + que + (ok ? '' : '   -> ' + det)); };
const J = new Function(txt('disponibilidad_jk.js') + '\n' + txt('cuenta_hoy_jk.js') + '\nreturn { dichoCuentaHoy, dichoDisponibilidad };')();

console.log('=== 1) Que se entiende ===');
const corto = r => !r ? 'nada' : r.duda ? 'duda' : r.quitar ? 'quitar:' + r.pais : r.pais + ':' + r.buscar.join('+');
for (const [t, e] of [
  ['hoy pasa la internacional de Darío', 'ecuador:internacional+dario'], ['Bot, hoy pasa la internacional de Darío, la de ahorros', 'ecuador:internacional+dario+ahorros'],
  ['pasa hoy la internacional de Dario', 'ecuador:internacional+dario'], ['usa la internacional de Darío hoy', 'ecuador:internacional+dario'], ['Pasa la internacional de Darío por hoy', 'ecuador:internacional+dario'],
  ['la cuenta de hoy es la internacional de Darío', 'ecuador:internacional+dario'], ['Cuenta de hoy: Austro corriente', 'ecuador:austro+corriente'], ['cambia la cuenta de hoy por la internacional de Darío', 'ecuador:internacional+dario'],
  ['hoy pasa la 23 de julio de Rosita', 'ecuador:23+julio+rosita'], ['hoy pasa la que termina en 1234', 'ecuador:1234'], ['para hoy usa la cuenta de Interbank de Perú', 'peru:interbank'], ['hoy damos la pichincha', 'ecuador:pichincha'],
  ['hoy pasa la que toca', 'quitar:ecuador'], ['hoy pasa la cuenta normal', 'quitar:ecuador'],
  ['hoy no pases la internacional de Kelvin', 'duda'], ['mañana pasa la internacional de Darío', 'duda'], ['hoy pasa la cuenta detal de pichincha', 'duda'],
  ['cuenta Ecuador', 'nada'], ['cuenta de hoy Ecuador', 'nada'], ['pásame la cuenta de hoy de Ecuador', 'nada'], ['pasa la cuenta de Ecuador de hoy', 'nada'], ['¿hoy pasa la internacional de Darío?', 'nada'], ['¿cuál es la cuenta de hoy?', 'nada'],
  ['hoy pasa Juan a cobrar al Pichincha', 'nada'], ['hoy va la plata al pichincha', 'nada'], ['hoy pasa el cliente de Guayaquil', 'nada'], ['hoy pasa el pago del pichincha 500$', 'nada'], ['hoy hay usdt', 'nada'], ['ya pasé la internacional de Darío', 'nada'], ['tasa Colombia mayor', 'nada']
]) { const r = corto(J.dichoCuentaHoy(t)); chk(r === e, '"' + t + '" -> ' + e, r); }

const fila = (m, si, num, tit, tipo = 'MAYOR', pais = 'Ecuador') => pais + ',' + m + ',' + si + ',"*CUENTA AUTORIZADA USD*\n\n🏦1) ' + num + '\n*' + m + '*\nC.i 0000000000\n*' + tit + '*\n\n*Concepto o motivo de pago*\n\n*CONTACTANOS AL 0990000000*",,' + tipo;
const CSV = ['Pais,Metodo,Disponible,Datos,Notas,Tipo', fila('Jep Ahorro', 'SI', '000100001111', 'Prueba Uno'), fila('Austro Ahorro', 'SI', '000100002222', 'Prueba Dos'), fila('Internacional Ahorro', 'SI', '000100004444', 'Dario Prueba'),
  fila('Austro Corriente', 'SI', '000100003333', 'Prueba Dos'), fila('Internacional Ahorro', 'NO', '000100005555', 'Kelvin Prueba'), fila('Pichincha Ahorro', 'SI', '000100006666', 'Prueba Dos'), fila('Mutualista Pichincha Ahorro', 'SI', '000100007777', 'Prueba Uno'),
  fila('Variadas', 'SI', '000100008888', 'Prueba Tres', 'DETAL'), fila('Interbank', 'SI', '000100009999', 'Prueba Cinco', 'AMBOS', 'Perú ')].join('\n');
const MAR = Date.UTC(2026, 11, 22, 16), DIA = 86400000, AV = '120363413942097019@g.us';
const reloj = ms => class extends Date { constructor(...a){ if (a.length) super(...a); else super(ms); } static now(){ return ms; } };
const AF = Object.getPrototypeOf(async function(){}).constructor;
const correr = async (c, entrada, tablas, ahora) => {
  const $ = n => { if (!(n in tablas)) throw new Error('no corrio ' + n); const its = tablas[n].map(json => ({ json })); return { all: () => its, first: () => its[0], item: its[0] }; };
  return ((await new AF('$input', '$', '$getWorkflowStaticData', 'Date', c)({ first: () => ({ json: entrada }), all: () => [{ json: entrada }] }, $, () => ({}), reloj(ahora))) || []).map(i => i.json);
};
const avisos = async (texto, guardado = null, ahora = MAR, o = {}) => {
  const p = (await correr(code(wf, 'Entender Pedido'), Object.assign({ texto, msgId: 'M1', jid: AV }, o.ent), {}, ahora))[0];
  if (!p) return [];
  return correr(code(wf, 'Armar Respuesta'), {}, { 'Entender Pedido': [p], 'Consultar Tasas': [{ data: '' }], 'Consultar Cuentas': [{ data: o.csv || CSV }], 'Redis Leer Monedas': [o.redis || { monedas: guardado }], 'Pedidos de Moneda': [{}] }, ahora);
};

console.log('\n=== 2) Avisos: la busca y la anota ===');
const a = (await avisos('hoy pasa la internacional de Darío'))[0], g = a && a.guardar;
chk(!!g && /Anotado ✅/.test(a.texto) && /Internacional Ahorro\* · Dario Prueba · termina en 4444/.test(a.texto), 'encuentra UNA y la anota, diciendo banco, titular y final', JSON.stringify(a));
chk(a.msgId === 'M1' && a.jid === AV && JSON.parse(g).dia === '2026-12-22' && !/000100004444/.test(a.texto), '   ...cita el mensaje y no repite el numero completo');
const dos = (await avisos('hoy pasa la austro'))[0];
chk(!dos.guardar && /Hay 2 cuentas/.test(dos.texto) && /2222/.test(dos.texto) && /3333/.test(dos.texto), 'si hay dos, pregunta cual y no anota', JSON.stringify(dos));
chk(/3333/.test((await avisos('hoy pasa la que termina en 3333'))[0].texto), '   ...y se puede elegir por el final');
const no = (await avisos('hoy pasa la internacional de Kelvin'))[0];
chk(!no.guardar && /está en \*NO\*/.test(no.texto), 'la que esta en NO no se pasa, y lo dice', JSON.stringify(no));
const nada = (await avisos('hoy pasa la internacional de Pedro'))[0];
chk(!nada.guardar && /No encontré/.test(nada.texto), 'si no existe, no adivina', JSON.stringify(nada));
chk(!(await avisos('hoy pasa la cuenta variadas'))[0].guardar, 'la del DETAL no se le pasa al mayor');
chk(/termina en 6666/.test((await avisos('hoy pasa la pichincha'))[0].texto), '"la pichincha" es el banco, no la mutualista');
chk(!(await avisos('hoy pasa la internacional de Darío', null, MAR, { redis: { error: 'x' } }))[0].guardar, 'si Redis falla, no pisa lo guardado');
chk(!(await avisos('hoy pasa la internacional de Darío', null, MAR, { csv: '<html>x</html>' }))[0].guardar, 'si Google falla, no anota');
const mon = JSON.parse((await avisos('hay usdt', g))[0].guardar);
chk(mon.m.BINANCE.e === 'si' && !!mon.cuentas.ecuador, '"hay usdt" despues no borra la cuenta');
const mc = JSON.parse((await avisos('hoy pasa la internacional de Darío', JSON.stringify({ dia: '2026-12-22', m: { ZELLE: { e: 'no' } } })))[0].guardar);
chk(mc.m.ZELLE.e === 'no' && !!mc.cuentas.ecuador, '   ...ni la cuenta borra la moneda');
const q = (await avisos('hoy pasa la que toca', g))[0];
chk(!!q.guardar && !JSON.parse(q.guardar).cuentas.ecuador, '"hoy pasa la que toca" la quita');
const vie = (await avisos('hoy pasa la internacional de Darío', null, MAR + 3 * DIA))[0];
chk(!!vie.guardar && /fin de semana/.test(vie.texto), 'en fin de semana la anota y avisa que no es de Pichincha ni Guayaquil');

console.log('\n=== 3) Quien la entrega ===');
// el pedazo de codigo de cada bot que saca la cuenta del dia, tal como quedo construido
const cm = code(may, 'Decidir Publicacion'), iM = cm.indexOf('function cuentaHoyDe(pais){'), fM = cm.indexOf('\n}\n', cm.indexOf("return c ? String(c.Datos || '')", iM)) + 3;
const delMayor = (red, ahora, pais = 'ecuador', csv = CSV) => new Function('$', 'Date', cm.slice(iM, fM) + '\nreturn cuentaHoyDe(' + JSON.stringify(pais) + ');')(n => ({ first: () => ({ json: n === 'Leer Tasas' ? { data: csv } : { monedas: red } }) }), reloj(ahora));
const ci = code(ia, 'Code in JavaScript'), pC = ci.indexOf('function parseCSV(text){'), bI = ci.indexOf('// ===== CUENTAS con ROTACION DIARIA'), bF = ci.indexOf('// ===== PERFIL DEL CLIENTE');
const delPrivado = (red, ahora, modo, pais = 'ecuador') => new Function('$', 'Date', 'modo', 'const memoria = {}, respaldo = {}, HORAS_RESPALDO_CUENTAS = 0, copiaVigente = () => false;\n' + ci.slice(pC, ci.indexOf('\n}\n', pC) + 3) + ci.slice(bI, bF) + '\nreturn (cuentas.find(c => normTxt(c.Pais) === ' + JSON.stringify(pais) + ') || {}).Datos;')(n => ({ first: () => ({ json: n === 'Consultar Cuentas' ? { data: CSV } : { monedas: red } }) }), reloj(ahora), modo);
// un dia en que el turno NO da ya la de Dario
const turno = delMayor(null, MAR);
chk(turno && !/4444/.test(turno), 'sin anotar nada, va el turno de la hoja', turno);
chk(/4444/.test(delMayor(g, MAR)) && /Válida solo hoy, martes 22 de diciembre/.test(delMayor(g, MAR)), 'el mayor da la de Dario, con la fecha de hoy');
chk(/4444/.test(delPrivado(g, MAR, 'mayor')), 'el chat privado de un mayorista tambien');
chk(/8888/.test(delPrivado(g, MAR, 'detal')), 'el detal sigue igual');
chk(/4444/.test((await avisos('cuenta Ecuador mayor', g))[0].texto), '"cuenta Ecuador mayor" en avisos muestra la misma');
chk(delMayor(g, MAR + DIA) === delMayor(null, MAR + DIA), 'al otro dia vuelve el turno');
chk(/9999/.test(delMayor(g, MAR, 'peru')), 'Peru no se toca');
chk(!/4444/.test(delMayor(g, MAR, 'ecuador', CSV.replace(/(Internacional Ahorro),SI/, '$1,NO'))), 'si la ponen en NO despues, deja de darla');
chk(delMayor('{malo', MAR) === turno && delMayor('', MAR) === turno, 'si lo guardado viene dañado, va el turno');

console.log('\n=== 4) Cableado ===');
const s = (w, n) => ((w.connections[n] || {}).main || []).map(x => (x || []).map(q => q.node).join()).join('|');
const red = w => w.nodes.find(x => x.name === 'Redis Leer Monedas');
chk(s(ia, 'Consultar Cuentas') === 'Redis Leer Monedas' && s(ia, 'Redis Leer Monedas') === 'Redis Leer Turno Cuentas' && s(ia, 'Redis Leer Turno Cuentas') === 'Consultar Mayorista', 'el bot de chats privados lee lo anotado antes de armar las cuentas', s(ia, 'Consultar Cuentas'));
chk([ia, may, wf].every(w => red(w) && red(w).parameters.key === 'monedasJK' && red(w).parameters.propertyName === 'monedas') && red(ia).onError === 'continueRegularOutput' && red(ia).alwaysOutputData === true, 'los tres leen la misma clave, y si Redis falla el bot sigue');
const comun = txt('cuenta_hoy_jk.js').trimEnd();
chk([code(bot, 'Solo Estos Numeros'), code(wf, 'Entender Pedido'), code(wf, 'Armar Respuesta')].every(c => c.includes(comun)) && code(bot, 'Solo Estos Numeros').includes('!!dichoCuentaHoy(texto)'), 'el bot principal deja pasar el mensaje, con el mismo codigo');
console.log(fallos ? '\nFALLARON ' + fallos : '\nTODO OK');
process.exit(fallos ? 1 : 0);
