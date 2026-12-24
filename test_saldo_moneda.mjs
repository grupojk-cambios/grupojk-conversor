// Prueba de "LO QUE QUEDA DE CADA MONEDA" (Kelvin, 22/12): "hay bs hasta 3000" baja con los pedidos que van en los grupos del pais.
// Todos los datos son INVENTADOS (el repo es publico). Uso:  node test_saldo_moneda.mjs   (despues de build_mayor y build_avisos_cuentas)
import { readFileSync } from 'fs';
const leer = f => readFileSync(f, 'utf8').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
const J = new Function(leer('disponibilidad_jk.js') + '\n' + leer('saldo_moneda.js') + '\nreturn { dolaresDelPedidoJK, pedidoDeFilaJK, gastadoJK, monedasConSaldoJK, avisoAgotadaJK, tasaHojaJK, monedaDelGrupoJK };')();
let fallos = 0;
const chk = (ok, et, det) => { if (!ok) fallos++; console.log('  ' + (ok ? 'OK   ' : 'FALLO') + ' ' + et + (ok ? '' : '  -> ' + JSON.stringify(det))); };
const CSV = 'Pais,Tasa Envio\nVenezuela,1067\nMerida-Efectivo Venezuela,1\nColombia,3410\n"Perú",3.4\nChile,950';
const CTA = '01020000000000000000', CTA2 = '01340000000000000000', T0 = Date.parse('2026-12-22T14:46:00Z');

console.log('=== 1) Los $ de un pedido (formas de verdad, numeros inventados) ===');
const V = (t, esp, et) => { const v = J.dolaresDelPedidoJK(t, 1067); chk(esp === null ? v === null : v !== null && Math.abs(v - esp) <= 0.01 * esp, (et || t.replace(/\n/g, ' / ')) + ' = ' + esp, v); };
const c = t => 'CLIENTE\nRST\n\n' + CTA + '\nVenezuela\nPersona Prueba\nC.I. 12345678\n' + t;
V(c('$800\n848.000 bs'), 800); V(c('bs 106.000\n$100'), 100);
V(c('523000\n500xrst'), 500); V(c('523000\n500'), 500); V(c('400 x 1050 = 420.000'), 400); V(c('monto 420.000 tasa 1050 total 400'), 400);
V(c('105000 bs 100$'), 100); V(c('Monto 200\n210.000 bs'), 200); V(c('Bs 533.500'), 500, 'solo Bs: entre la tasa'); V(c('$226.26'), 226.26); V(c('Monto: 150'), 150);
V(c('1.050.000 bs\n1000$'), 1000, 'un millon con puntos'); V(c('1050000\n1000'), 1000, 'un millon pegado');
V('Pago movil\n0102\n04240000000\nV-12345678\n100$ 105.000 bs', 100, 'pago movil'); V('0102 0000 0000 0000 0000\nCedula 12.345.678\n300$', 300, 'cuenta y cedula con separadores');
V(CTA + '\n100$ 105.000 bs\n' + CTA2 + '\n200$ 210.000 bs', 300, 'dos cuentas: se suman'); V(CTA + '\n100$ 105.000\n' + CTA2 + '\n200$ 210.000\ntotal 300$ 315.000', 300, 'el total no se cuenta dos veces');
V(CTA + '\n100$ 105.000\n' + CTA2 + '\n100$ 105.000', 200, 'dos cuentas con el mismo monto');
V(c(''), null, 'sin monto: no se inventa');
chk(J.dolaresDelPedidoJK('ES00 0000 0000 0000 0000 0000\nPersona\n90 euros', 0.9) === 100, 'Europa: 90 euros / 0.9 = 100');
chk(J.monedaDelGrupoJK('PANAMÁ') === 'Panamá' && J.monedaDelGrupoJK('EURO') === 'Europa' && J.monedaDelGrupoJK('CUBA') === 'Cuba', 'grupos de Panama, Cuba y Euro');
V(CTA + '\nPersona Prueba\n9123456\nBs 53,350', 50, 'cedula suelta de 7 cifras y Bs marcado'); V(CTA + '\nPersona Prueba\n9.123.456\nBs 53.350', 50, 'cedula suelta con puntos');
V(CTA + '\nPersona Prueba\n9123456', null, 'solo la cedula: no es un monto'); V(CTA + '\nPersona Prueba\n1.067.000', 1000, 'un millon redondo sin decir Bs si');
chk(J.dolaresDelPedidoJK('Yape 900000000\nPersona\n102 soles', 3.4) === 30, 'Peru: 102 soles / 3.4 = 30');
chk(J.dolaresDelPedidoJK('900 000 000 Persona\nYape\n75$\nTasa 3.32\n249 soles', 3.4) === 75, 'Peru: 75$ / 249 soles');
chk(J.dolaresDelPedidoJK('Nequi\n3000000000\nPersona\n100$\n323.369 pesos', 3410) === 100, 'Colombia: 100$ / 323.369 pesos');
chk(J.dolaresDelPedidoJK('Bancolombia\n00000000000\nEnviar: 1.000.000 cop', 3410) === 293.26, 'Colombia: solo pesos');
chk(J.tasaHojaJK(CSV, 'Venezuela') === 1067 && J.tasaHojaJK(CSV, 'Perú') === 3.4 && J.tasaHojaJK('pagina de error', 'Venezuela') === 0, 'la tasa de la hoja (la de Efectivo Venezuela no)');

console.log('=== 2) Que cuenta y que no ===');
let n = 0;
const fila = (texto, min, o = {}) => { n++; return Object.assign({ id: 100 + n, mensaje_id: 'M' + n, fecha_mensaje: new Date(T0 + min * 60000).toISOString(), tipo: 'beneficiario', texto, monto_usd: null },
  o, { datos: Object.assign({ grupo_nombre: 'VENEZUELA', registros: [{ tipo: 'beneficiario' }] }, o.datos) }); };
const no = (t, o, et) => chk(J.pedidoDeFilaJK(fila(t, 1, o), 'Venezuela', 1067) === null, 'no es un pedido: ' + (et || t), J.pedidoDeFilaJK(fila(t, 1, o), 'Venezuela', 1067));
const sinReg = { tipo: 'otro', datos: { registros: [] } };
no(c('$100'), { datos: { cita_id: 'X' } }, 'una respuesta que cita'); no('', { tipo: 'captura' }, 'una foto'); no('Quedan 400.000bs', sinReg); no('Ya no me quedan bs', sinReg);
no('COMPRA\n2.000\n@1.050', sinReg); no('@593990000000 pido', {}); no('BS NUEVO\n' + CTA + '\n500.000', {}); no('Ana 150.000\nRosa 320.000', sinReg, 'lista de saldos');
chk(J.monedaDelGrupoJK('🇻🇪 VENEZUELA') === 'Venezuela' && J.monedaDelGrupoJK('BANESCO') === 'Venezuela' && !J.monedaDelGrupoJK('MONEY Venezuela') && !J.monedaDelGrupoJK('BOLIVARES EFECTIVO') && !J.monedaDelGrupoJK('PICHINCHA'), 'VENEZUELA y BANESCO si; MONEY y EFECTIVO no');

console.log('=== 3) La cuenta ===');
const M = { Venezuela: { e: 'si', max: 3000, t: T0 }, ZELLE: { e: 'si', max: null, t: T0 } };
const cta = k => '0102' + String(k).padStart(16, '0'), ped = (k, usd) => cta(k) + '\nPersona\n' + usd + '$\n' + usd * 1050 + ' bs';
const g = (f, h) => J.gastadoJK(M, f, CSV, h).Venezuela;
const a = fila(ped(1, 500), 1), b = fila(ped(2, 300), 2, { datos: { grupo_nombre: 'BANESCO' } });
chk(g([a, b]).usado === 800 && g([a, b]).pedidos === 2, 'suma VENEZUELA + BANESCO', g([a, b]));
chk(g([fila(ped(3, 500), -5), a]).usado === 500, 'lo de ANTES de anotarlo no se resta');
chk(g([a, b, { id: 900, mensaje_id: 'BORRADO-' + a.mensaje_id, fecha_mensaje: new Date(T0 + 9e5).toISOString(), datos: { borrado_id: a.mensaje_id } }]).usado === 300, 'un pedido borrado deja de restar');
chk(g([a, fila(ped(1, 500), 56)]).usado === 500, 'el mismo pedido reenviado: una vez');
const fotoDe = (x, min) => fila('', min, { tipo: 'captura', datos: { cita_id: x.mensaje_id } }), foto1 = fotoDe(a, 20), otra = fila(ped(1, 500), 42), foto2 = fotoDe(a, 50);
chk(g([a, foto1, otra]).usado === 1000, 'misma cuenta y monto, pero el primero YA tenia su foto de pago: son dos');
chk(g([a, otra, foto2]).usado === 500, 'si la foto llega despues del reenvio: sigue siendo uno');
chk(g([a, fila(ped(1, 200), 1)]).usado === 700, 'misma cuenta con otro monto: son dos');
chk(g([a, fila(cta(8) + '\nPersona', 3)]).sinMonto === 1, 'sin monto: se dice, no se adivina');
chk(g([a, fila(ped(4, 100), 3, { datos: { grupo_nombre: 'COLOMBIA' } })]).usado === 500, 'lo de otro pais no resta');
chk(g([{}]).usado === 0 && g([{ error: 'x' }]).usado === 0, 'sin filas, o si Supabase falla: no se cae');
const caja = (max, f) => J.gastadoJK({ ZELLE: { e: 'si', max, t: T0 } }, f, CSV).ZELLE;
const z1 = fila('correo@ejemplo.com\nPersona\n240$', 1, { monto_usd: 240, datos: { grupo_nombre: 'ZELLE' } }), z2 = fila('247.20\nCLIENTE\n240', 2, { tipo: 'otro', datos: { grupo_nombre: 'ZELLE', registros: [], caja: 'ZELLE' } });
chk(caja(500, [z1, z2]).usado === 240 && caja(500, [z1, z2]).pedidos === 1 && caja(500, [z1]).usado === 240, 'Zelle en 2 mensajes: una vez, y lo que se entrega', caja(500, [z1, z2]));

console.log('=== 4) Baja hasta agotarse ===');
const f3 = [a, b, fila(ped(5, 1200), 10), fila(ped(6, 1000), 12), fila(ped(7, 100), 14)];
chk(J.monedasConSaldoJK(M, f3.slice(0, 3), CSV).Venezuela.max === 1000, 'quedan 1000 de 3000');
const ago = J.monedasConSaldoJK(M, f3.slice(0, 4), CSV);
chk(!ago.Venezuela && ago.ZELLE.e === 'si', 'agotado: deja de decir que hay (y no toca Zelle)', ago);
const avisos = f3.map(f => J.avisoAgotadaJK(M, f3, CSV, f));
chk(avisos.filter(Boolean).length === 1 && /ya se agotó: bolívares[\s\S]*3000\$ y van 3000\$ en 4 pedidos \(VENEZUELA y BANESCO\)/.test(avisos[3]), 'avisa UNA vez, con el pedido que cruza el limite', avisos);

console.log('=== 5) En los workflows ===');
const wf = f => JSON.parse(leer(f)), may = wf('workflow_mayor.json'), avi = wf('workflow_avisos_cuentas.json');
const nodo = (w, x) => w.nodes.find(k => k.name === x), limpio = s => s.replace(/\r\n/g, '\n');
const pm = nodo(may, 'Pedidos de Moneda'), pa = nodo(avi, 'Pedidos de Moneda');
chk(pm.parameters.filterString === pa.parameters.filterString && [pm, pa].every(x => x.parameters.operation === 'getAll' && x.executeOnce && x.alwaysOutputData && x.onError === 'continueRegularOutput' && x.credentials.supabaseApi), 'el nodo es igual en los dos, solo lee y si falla no se cae');
const comun = leer('saldo_moneda.js').trimEnd();
chk([nodo(may, 'Decidir Publicacion'), nodo(may, 'Hace Falta Publicar?'), nodo(avi, 'Armar Respuesta')].every(x => limpio(x.parameters.jsCode).includes(comun)), 'los dos llevan el mismo saldo_moneda.js');
const filtro = (monedas, ahora) => { const D = class extends Date { constructor(...x){ x.length ? super(...x) : super(ahora); } static now(){ return ahora; } };
  return new Function('$', 'Date', 'return ' + pm.parameters.filterString.replace(/^=\{\{/, '(').replace(/\}\}$/, ')'))(() => ({ first: () => ({ json: { monedas } }) }), D); };
const HOY = JSON.stringify({ dia: '2026-12-22', m: M });
chk(!/\}\}/.test(pm.parameters.filterString.slice(3, -2)), 'la formula no trae }} por dentro (n8n la cortaria)');
chk(/^fecha_mensaje=gte\.2026-12-22T14:46:00\.000Z[&]or=\(datos->>grupo_nombre\.ilike\.\*venezuela\*,.*mensaje_id\.like\.BORRADO-\*\)[&]order=id\.asc$/.test(filtro(HOY, T0 + 6e5)), 'busca desde que lo anotaron', filtro(HOY, T0 + 6e5));
chk([[null, T0], [HOY, T0 + 86400000], [JSON.stringify({ dia: '2026-12-22', m: { ZELLE: { e: 'si', max: null, t: T0 } } }), T0]].every(([x, t]) => filtro(x, t) === 'id=eq.-1'), 'sin limite, o el de ayer: no trae nada');
const AF = Object.getPrototypeOf(async function(){}).constructor;
const arma = async (p, monedas, filas) => { const T = { 'Entender Pedido': [p], 'Redis Leer Monedas': [{ monedas }], 'Pedidos de Moneda': filas, 'Consultar Tasas': [{ data: CSV }] };
  const D = class extends Date { constructor(...x){ x.length ? super(...x) : super(T0 + 3.6e6); } static now(){ return T0 + 3.6e6; } };
  return (await new AF('$input', '$', '$getWorkflowStaticData', 'Date', nodo(avi, 'Armar Respuesta').parameters.jsCode)({}, k => ({ all: () => T[k].map(json => ({ json })), first: () => ({ json: T[k][0] }) }), () => ({}), D))[0].json; };
const ver = { pedido: 'moneda_ver', texto: 'hay bs?', msgId: 'A', jid: 'J' };
const r1 = await arma(ver, HOY, f3.slice(0, 3)), r2 = await arma(ver, HOY, f3), r3 = await arma(ver, HOY, [{ error: 'x' }]);
chk(/bolívares: \*sí hay\* · quedan \*1000\$\* de 3000\$ \(3 pedidos\)/.test(r1.texto), '"¿hay bs?" en avisos dice cuanto queda', r1.texto);
chk(/ya se agotó/.test(r2.texto) && /no pude leer cuánto queda/.test(r3.texto), '   ...si se agoto, o si no pudo leer', [r2.texto, r3.texto]);
const r4 = await arma({ pedido: 'moneda', dicho: [{ id: 'Venezuela', e: 'si', max: 2000 }], texto: 'hay bs hasta 2000', msgId: 'A', jid: 'J' }, HOY, f3);
chk(/hasta 2000\$, y voy restando lo que pasen a VENEZUELA y BANESCO/.test(r4.texto) && JSON.parse(r4.guardar).m.Venezuela.t === T0 + 3.6e6, 'anotar otra vez empieza la cuenta de nuevo', r4);
// "entraron 4000$ de bs" (Kelvin, 22/12): 3000 - 3900 vendidos = -900; + 5000 = 4100
const entra = (max, monedas, filas) => arma({ pedido: 'moneda', dicho: [{ id: 'Venezuela', e: 'si', max, suma: true }], texto: 'entraron', msgId: 'A', jid: 'J' }, monedas, filas);
const f39 = [fila(ped(11, 2000), 1), fila(ped(12, 1900), 2)], r5 = await entra(5000, HOY, f39), v5 = JSON.parse(r5.guardar).m.Venezuela;
chk(/le sumé 5000\$ · quedan \*4100\$\* de 8000\$/.test(r5.texto) && v5.max === 8000 && v5.t === T0, 'lo vendido de mas se descuenta de lo que entra', [r5.texto, v5]);
const r6 = await entra(4000, r5.guardar, f39);
chk(/quedan \*8100\$\* de 12000\$/.test(r6.texto), 'y lo siguiente se vuelve a sumar: 12000 en el dia', r6.texto);
const r7 = await entra(500, HOY, f39);
chk(/le sumé 500\$ · según mi cuenta \*ya se agotó\*/.test(r7.texto), 'si aun asi no alcanza, lo dice', r7.texto);
console.log('=== 6) "Cuantos bs queda?" (24/12) ===');
{
const memQ = {}, ent = async (texto, memo = {}, o = {}) => { const D = class extends Date { constructor(...x){ x.length ? super(...x) : super(T0 + 3.6e6); } static now(){ return T0 + 3.6e6; } };
  return ((await new AF('$input', '$', '$getWorkflowStaticData', 'Date', nodo(avi, 'Entender Pedido').parameters.jsCode)({ first: () => ({ json: Object.assign({ texto, msgId: 'M', jid: '120363415347753453@g.us', ordenes: true }, o) }) }, () => { throw new Error('x'); }, () => memo, D))[0] || { json: {} }).json; };
for (const t of ['Cuantos bs queda?', 'cuánto queda de bs', 'bs cuánto queda', 'que queda de bs', '¿cuánto nos queda en bolívares?', 'cuantos bolivares hay', 'queda bs?', 'cuantos dolares quedan de bs hoy']){
  const p6 = await ent(t), r = p6.pedido === 'moneda_ver' ? await arma(p6, HOY, f3.slice(0, 3)) : p6;
  chk(r.texto === '*Bolívares:* quedan *1000$* de 3000$ (3 pedidos)' && !r.guardar, '"' + t + '" dice solo esa moneda', r); }
await ent('Cuantos bs queda?', memQ);
const p7 = await ent('No de los que tu llevas la cuenta en "sí hay hasta"', memQ);
chk(p7.pedido === 'moneda_ver' && String(p7.queda) === 'Venezuela', '"los que tú llevas la cuenta en sí hay hasta" sigue con los bs', p7);
const q8 = await arma(await ent('cuanto queda de usdt'), HOY, []), q9 = await arma(await ent('cuánto queda?'), HOY, f3.slice(0, 3)), q10 = await arma(await ent('cuánto queda?'), null, []);
chk(/^\*USDT:\* hoy no me han dicho hasta cuánto hay.*hay usdt hasta 1000\$/.test(q8.texto), 'sin límite anotado: lo dice claro', q8.texto);
chk(/Bolívares:\* quedan \*1000\$\*/.test(q9.texto) && /Hoy no me han dicho/.test(q10.texto), 'sin nombrar moneda: todas las que tienen límite, o que no hay ninguna', [q9.texto, q10.texto]);
for (const t of ['saldo en bs', 'cuantos bs queda en el sistema contable?', 'cuánto queda por pagar en bs?', 'cuánto hay en bolívares por cobrar?', 'cuánto queda de saldo en zelle?', 'cuantos clientes hay hoy?']){ const p = await ent(t); chk(p.pedido !== 'moneda_ver' && p.pedido !== 'moneda', '"' + t + '" sigue yendo a contabilidad', p); }
const p11 = await ent('hay bs hasta 3000$'), p12 = await ent('quedan 5000$ en bs');
chk(p11.pedido === 'moneda' && p12.pedido === 'moneda' && p12.dicho[0].max === 5000, 'anotar el límite sigue igual', [p11, p12]);
}
const r8 = await entra(4000, null, []);
chk(/hasta 4000\$/.test(r8.texto) && JSON.parse(r8.guardar).m.Venezuela.t === T0 + 3.6e6, 'sin nada anotado antes: empieza ahi', r8.texto);

console.log(fallos ? 'FALLARON ' + fallos : 'TODO OK');
