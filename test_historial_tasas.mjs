// Prueba de "HISTORIAL DE TASAS" (pedido de Kelvin, 23/12): cada 2 horas se guarda lo que cambio en la hoja, a las 11 pm la foto de todo, y en
// el grupo de ordenes el bot contesta "¿a que tasa vendi el 12 de diciembre?" con lo guardado.
//   1) "Que Cambio": que se guarda y que no, con las mismas tasas de la app.
//   2) "Entender Pedido": que es una pregunta por la tasa de otro dia (y que no).
//   3) "Armar Respuesta": la tasa de ese dia, sin inventar.
//   4) El cableado.
// Los datos son INVENTADOS.   Uso:  node test_historial_tasas.mjs
import { readFileSync } from 'fs';
import * as app from './src/constants.js';

const leer = f => JSON.parse(readFileSync(f, 'utf8').replace(/^\uFEFF/, ''));
const wf = leer('workflow_historial_tasas.json'), wfA = leer('workflow_avisos_cuentas.json');
const nodo = (w, n) => w.nodes.find(x => x.name === n);
const AsyncFunction = Object.getPrototypeOf(async function(){}).constructor;
let fallos = 0;
const chk = (ok, que, detalle) => { if (!ok) fallos++; console.log('  ' + (ok ? 'OK   ' : 'FALLO') + ' ' + que + (ok ? '' : '\n        ' + (typeof detalle === 'string' ? detalle : JSON.stringify(detalle)))); };
const reloj = ms => class extends Date { constructor(...a){ if (a.length) super(...a); else super(ms); } static now(){ return ms; } };
const correr = async (codigo, { entrada = {}, tablas = {}, ahora, memoria = {} }) => {
  const $ = n => { if (!(n in tablas)) throw new Error('Node "' + n + '" not executed'); const its = tablas[n].map(json => ({ json })); return { all: () => its, first: () => its[0] }; };
  const out = await new AsyncFunction('$input', '$', '$getWorkflowStaticData', 'Date', codigo)({ first: () => ({ json: entrada }), all: () => [{ json: entrada }] }, $, () => memoria, reloj(ahora));
  return (out || []).map(i => i.json);
};
const ec = (dia, hora) => Date.parse(dia + 'T' + hora + ':00-05:00');

const hoja = cambio => ['Pais,Tasa Envio,Margen Envio,Tasa Recibo,Margen Recibo,Factor EUR,ISO Bandera,Código Banco,Nombre Moneda,Margen Envio Mayor,Margen Recibo Mayor,Ciudades,Margen Envío VIP,Margen Mayor X RST,Margen Mayor 1000,Cruces especiales',
  'Ecuador,1,0,1,0,,ec,USD,Dólar,,,,,,,"Efectivo Venezuela 12"',
  'Colombia,' + (cambio || 4000) + ',3,3800,3,,co,COP,Peso Colombiano,2,2,,2.5,1.5,1,',
  'Venezuela,300,4,290,4,,ve,VES,Bolívar,3,3,,,2.5,2,',
  'Europa,0.9,5,0.85,5,1,eu,EUR,Euro,4,4,,,,,',
  'Zelle,1,3,1,3,,us,USD,Dólar,2,2,,,,,',
  'Merida-Efectivo Venezuela,1,5,1,5,,ve,USD,Dólar,4,4,Merida,,,,',
  'Caracas-Efectivo Venezuela,1,5,1,5,,ve,USD,Dólar,4,4,Caracas,,,,',
  'Cuba,0,6,0,6,,cu,CUP,Peso Cubano,5,5,,,,,'].join('\n');

console.log('=== 1) Que Cambio ===');
const que = nodo(wf, 'Que Cambio').parameters.jsCode;
const vuelta = (previas, ms, csv = hoja()) => correr(que, { ahora: ms, tablas: { 'Leer Hoja': [{ data: csv }], 'Leer Historial': previas.length ? previas : [{}] } });
let idF = 100;
const guardar = (filas, ms) => filas.map(f => Object.assign({ id: idF++, creado: new Date(ms).toISOString() }, f));
let base;
{
  const t0 = ec('2026-12-23', '09:00');
  const uno = await vuelta([], t0);
  chk(uno.map(f => f.pais).join() === 'Colombia,Venezuela,Europa,Zelle,Merida-Efectivo Venezuela,Caracas-Efectivo Venezuela', 'la primera vez guarda todo lo que tiene tasa (sin Ecuador ni lo que esta en 0)', uno.map(f => f.pais));
  const co = uno[0];
  chk(co.tasa_detal === 3880 && co.tasa_mayor_cuenta === 3920 && co.tasa_mayor_rst === 3940 && co.tasa_mayor_1000 === 3960 && co.tasa_detal_vip === 3900 && co.tasa_recibo_detal === 3914 && co.tasa_recibo_mayor === 3876,
    'Colombia: detal, VIP, mayor, RST, 1000$+ y las de recibir', co);
  chk(co.dia === '2026-12-23' && co.hora_ec === '09:00' && co.fuente === 'revision_hoja' && co.envio_nuevo === 4000 && !('id' in co), 'con el dia y la hora de Ecuador', co);
  // las mismas que da la app
  globalThis.localStorage = { d: {}, getItem(k){ return this.d[k] ?? null; }, setItem(k, v){ this.d[k] = String(v); }, removeItem(k){ delete this.d[k]; } };
  const f0 = globalThis.fetch; globalThis.fetch = async () => ({ ok: true, text: async () => hoja() });
  await app.sincronizarGoogleSheets(); globalThis.fetch = f0;
  const ps = app.cargarPaises(), eq = ps.find(x => x.nombre === 'Ecuador');
  chk(uno.every(f => { const d = ps.find(x => x.nombre === f.pais); return Math.abs(app.calcularConversion(eq, d, 1, ps, 'detal') - f.tasa_detal) < 0.0001 && Math.abs(app.calcularConversion(eq, d, 1, ps, 'mayor') - f.tasa_mayor_cuenta) < 0.0001; }), 'iguales a las de la app en todos', uno);
  chk(uno[4].tasa_detal === 0.88 && uno[4].tasa_mayor_cuenta === 0.96, 'Efectivo Venezuela con su cruce especial (12%) en detal', uno[4]);
  base = guardar(uno, t0);
  chk((await vuelta(base, ec('2026-12-23', '11:00'))).length === 0, 'si nada cambio no guarda nada');
  const dos = await vuelta(base, ec('2026-12-23', '13:00'), hoja(4050));
  chk(dos.length === 1 && dos[0].pais === 'Colombia' && dos[0].envio_anterior === 4000 && dos[0].envio_nuevo === 4050, 'si cambio Colombia (a mano en la hoja) guarda solo Colombia, con la anterior', dos);
  const margen = await vuelta(base, ec('2026-12-23', '13:00'), hoja().replace('300,4,290', '300,5,290'));
  chk(margen.length === 1 && margen[0].pais === 'Venezuela' && margen[0].tasa_detal === 285, 'si solo cambio el margen tambien lo guarda', margen);
  const foto = await vuelta(base.concat(guardar(dos, ec('2026-12-23', '13:00'))), ec('2026-12-23', '23:00'), hoja(4050));
  chk(foto.length === 6 && foto.every(f => f.fuente === 'foto_cierre' && f.dia === '2026-12-23'), 'a las 11 pm guarda todas, aunque no hayan cambiado', foto.length);
  // Telegram: sin tasas de recibir, y con la hoja publicada todavia vieja
  const tg = Object.assign({}, base[0], { id: 900, creado: new Date(ec('2026-12-23', '10:58')).toISOString(), envio_nuevo: 4100, tasa_detal: 3977, tasa_recibo_detal: null, tasa_recibo_mayor: null, fuente: 'telegram_tasas' });
  chk((await vuelta(base.concat(tg), ec('2026-12-23', '11:00'))).length === 0, 'cambiada por Telegram hace 2 minutos y la hoja aun vieja: no anota la vieja encima');
  const tgOk = Object.assign({}, base[0], { id: 901, creado: new Date(ec('2026-12-23', '10:00')).toISOString(), tasa_recibo_detal: null, tasa_recibo_mayor: null, fuente: 'telegram_tasas' });
  chk((await vuelta(base.concat(tgOk), ec('2026-12-23', '11:00'))).length === 0, 'que Telegram no traiga las de recibir no cuenta como cambio');
  chk((await vuelta(base.map(f => Object.assign({}, f, { envio_nuevo: String(f.envio_nuevo), tasa_detal: String(f.tasa_detal) })), ec('2026-12-23', '11:00'))).length === 0, 'los numeros que llegan como texto no cuentan como cambio');
  // la hoja sin tasa de recibo llega como 0; Telegram la guarda vacia (visto en vivo el 23/12 con Bolivia, Cuba...)
  const sinRecibo = hoja() + '\nBolivia,7,6,,6,,bo,BOB,Boliviano,5,5,,,,,', bo = (await vuelta([], t0, sinRecibo)).find(f => f.pais === 'Bolivia');
  chk(bo.recibo_nuevo === null && bo.tasa_recibo_detal === null && bo.tasa_detal > 0, 'sin tasa de recibo la guarda vacia, no en 0', bo);
  for (const v of [null, 0]) chk((await vuelta(base.concat(guardar([Object.assign({}, bo, { recibo_nuevo: v })], t0)), ec('2026-12-23', '11:00'), sinRecibo)).length === 0, '   ...y que antes este ' + (v === null ? 'vacia' : 'en 0') + ' no cuenta como cambio');
  for (const mala of ['<html>error</html>', '']){
    let err = ''; try { await vuelta(base, ec('2026-12-23', '23:00'), mala); } catch(e){ err = e.message; }
    chk(/No se pudo leer la hoja/.test(err), 'Google no contesta' + (mala ? ' (pagina de error)' : ' (vacio)') + ': falla y no guarda nada', err);
  }
}

console.log('\n=== 2) Entender Pedido ===');
const ORD = '120363000000000099@g.us', AHORA = ec('2026-12-23', '18:00'), entC = nodo(wfA, 'Entender Pedido').parameters.jsCode;      // miercoles
const ent = async (texto, memoria = {}, extra = {}) => (await correr(entC, { ahora: AHORA, memoria, entrada: Object.assign({ texto, msgId: 'M1', jid: ORD, ordenes: true }, extra) }))[0] || null;
const D12 = '2026-12-12';
for (const [t, desde, hasta, paises, modo] of [
  ['a que tasa bvendi el 12 de diciembre', D12, D12, '', ''], ['¿A qué tasa vendí el 12 de diciembre?', D12, D12, '', ''],
  ['a que tasa vendi el 12 dic', D12, D12, '', ''], ['a que tasa vendimos el 12-12', D12, D12, '', ''], ['tasas del 12/12/2026', D12, D12, '', ''],
  ['a que tasa vendi los bolivares el 12 de diciembre', D12, D12, 'venezuela', ''], ['a cuanto vendi los pesos colombianos ayer', '2026-12-22', '2026-12-22', 'colombia', ''],
  ['tasa Colombia mayor ayer', '2026-12-22', '2026-12-22', 'colombia', 'mayor'], ['cual era la tasa de Ecuador a Venezuela el lunes al detal', '2026-12-21', '2026-12-21', 'venezuela,ecuador', 'detal'],
  ['a como estaba el bolivar ayer', '2026-12-22', '2026-12-22', 'venezuela', ''], ['a que tasa vendi hoy', '2026-12-23', '2026-12-23', '', ''],
  ['tasas de colombia del 12/12 al 15/12', D12, '2026-12-15', 'colombia', ''], ['historial de tasas de peru', '2026-12-17', '2026-12-23', 'peru', ''],
  ['tasa del efectivo en Venezuela ayer', '2026-12-22', '2026-12-22', 'efectivo venezuela', ''],
]){
  const r = await ent(t);
  chk(r && r.pedido === 'tasa_historial' && r.rango.desde === desde && r.rango.hasta === hasta && r.paises.join() === paises && r.modo === modo && r.ordenes === true, '"' + t + '"', r);
}
for (const [t, esp] of [['tasa Colombia mayor', 'tasa_par'], ['tasa de hoy Colombia', 'tasa_par'], ['100$ Ecuador a Colombia', 'cotizar'], ['pizarra mayor', 'pizarra'], ['cuenta Ecuador', 'cuenta'], ['hay bs $4000', 'moneda'],
  ['cuanto vendimos ayer', 'preguntaIA'], ['ganancia de ayer', 'preguntaIA'], ['que cuenta usamos ayer', 'preguntar']]){
  const r = await ent(t); chk(r && r.pedido === esp, '"' + t + '" sigue igual (' + esp + ')', r);
}
{
  const m = {};
  await ent('a que tasa vendi el 12 de diciembre', m);
  const a = await ent('y a colombia?', m), b = await ent('y al mayor', m), c = await ent('y el 11?', m);
  chk(a.pedido === 'tasa_historial' && a.rango.desde === D12 && a.paises.join() === 'colombia', 'despues, "y a colombia?" sigue con ese dia', a);
  chk(b.modo === 'mayor' && b.paises.join() === 'colombia' && b.rango.desde === D12, '   ..."y al mayor"', b);
  chk(c.rango && c.rango.desde === '2026-12-11' && c.paises.join() === 'colombia', '   ..."y el 11?"', c);
  chk((await ent('100$ a Colombia', m)).pedido === 'cotizar' && (await ent('y al mayor', m)).pedido !== 'tasa_historial', '   ...si cotizan otra cosa, "y al mayor" ya es de esa cotizacion');
  const f = {}, q = await ent('a que tasa vendi los bolivares', f), s = await ent('el 12 de diciembre', f);
  chk(q.pedido === 'preguntar' && /De qué día/.test(q.pregunta), 'sin decir el dia, pregunta cual', q);
  chk(s && s.pedido === 'tasa_historial' && s.paises.join() === 'venezuela' && s.rango.desde === D12, '   ...y con el dia contesta', s);
  const av = await ent('a que tasa vendi el 12 de diciembre?', {}, { ordenes: false, mover: true });
  chk(av && av.pedido === 'preguntar' && /Ordenes Para el BOT/.test(av.pregunta), 'en el grupo de avisos le dice donde preguntarlo', av);
  chk(!(await ent('la tasa de ayer estuvo buena', {}, { ordenes: false, mover: true })), 'un comentario en avisos: se calla');
}

console.log('\n=== 3) Armar Respuesta ===');
const arm = nodo(wfA, 'Armar Respuesta').parameters.jsCode;
const resp = async (texto, filas, memoria = {}) => { const p = await ent(texto, memoria);
  const d = p.rango ? new Date(Date.parse(p.rango.desde) - 30 * 86400000).toISOString().slice(0, 10) : '';
  return (await correr(arm, { ahora: AHORA, tablas: { 'Entender Pedido': [p], 'Historial de Tasas': filas.filter(f => !f.dia || (f.dia >= d && f.dia <= p.rango.hasta)) } }))[0].texto; };
const fila = (id, dia, hora, pais, detal, mayor, mas = {}) => Object.assign({ id, creado: dia + 'T' + hora + ':00-05:00', dia, hora_ec: hora, pais, tasa_detal: detal, tasa_mayor_cuenta: mayor, tasa_mayor_rst: null, tasa_mayor_1000: null, fuente: 'telegram_tasas' }, mas);
const H = [fila(1, '2026-12-10', '09:10', 'Colombia', 3100, 3150), fila(2, '2026-12-10', '09:10', 'Venezuela', 900.5, 910, { tasa_mayor_rst: 915 }), fila(3, '2026-12-12', '10:05', 'Colombia', 3120, 3170), fila(4, '2026-12-12', '14:19', 'Colombia', 3149, 3216),
  fila(5, '2026-12-14', '09:00', 'Colombia', 3200, 3250)];
{
  const t = await resp('a que tasa vendi el 12 de diciembre', H);
  console.log(t.replace(/^/gm, '      | '));
  chk(/Tasas del sábado 12 de diciembre/.test(t) && /\*Colombia:\* detal \*3[.,]?149/.test(t) && !/3[.,]?200/.test(t), 'la de ese dia al cierre, no la de despues', t);
  chk(/\*Venezuela:\*.*900[.,]5.*anotada el 10\/12/.test(t), 'el pais sin cambios ese dia: la ultima, diciendo de cuando es', t);
  chk(/solo tengo lo que se cambió por Telegram/.test(t), 'avisa que de esa fecha solo hay lo de Telegram', t);
  const c = await resp('a que tasa vendi colombia el 12 de diciembre', H);
  console.log(c.replace(/^/gm, '      | '));
  chk(/hasta las 10:05.*3[.,]?100/.test(c) && /desde las 10:05.*3[.,]?120/.test(c) && /desde las 14:19.*3[.,]?149/.test(c) && !/Venezuela/.test(c), 'con el pais, cada cambio con su hora', c);
  const m = await resp('tasa Venezuela mayor el 12 de diciembre', H);
  chk(/mayor \*910/.test(m) && /RST 915/.test(m) && !/detal/.test(m), 'solo el mayor si lo dicen', m);
  chk(/no tengo nada guardado de ese día/.test(await resp('tasa de peru el 12 de diciembre', H)), 'un pais sin datos: lo dice, no inventa');
  chk(/empieza el jueves 10 de diciembre de 2026/.test(await resp('a que tasa vendi el 5 de diciembre', H)), 'antes del 10/12: dice desde cuando hay');
  chk(/No pude leer el historial/.test(await resp('a que tasa vendi el 12 de diciembre', [{ error: 'x' }])), 'si Supabase falla: lo dice');
  chk(/No tengo tasas guardadas/.test(await resp('a que tasa vendi el 12 de diciembre', [{}])), 'sin nada guardado: lo dice');
  const r = await resp('tasas de colombia del 12/12 al 15/12', H);
  chk(/desde las 14\/12 09:00.*3[.,]?200|14\/12 09:00/.test(r), 'varios dias de un pais: los cambios con su fecha', r);
  chk(/De qué país/.test(await resp('tasas del 12/12 al 15/12', H)), 'varios dias sin pais: pregunta cual');
  // con la revision ya corriendo
  const hoyF = guardar((await vuelta([], ec('2026-12-22', '23:00'))), ec('2026-12-22', '23:00'));
  const y = await resp('a que tasa vendi ayer', H.concat(hoyF));
  console.log(y.replace(/^/gm, '      | '));
  chk(!/Telegram/.test(y) && /\*Efectivo Venezuela:\*/.test(y) && !/Merida-/.test(y) && /Zelle/.test(y) && /Europa/.test(y), 'con la foto del cierre: todas, sin el aviso, y las ciudades iguales en una linea', y);
  chk(/recibiendo de allá: detal \*3[.,]?914/.test(await resp('tasa de colombia ayer', hoyF)), 'con el pais, tambien la de recibir');
}

// (23/12, Kelvin) un estado con dos ciudades donde se entrega efectivo
{
  const dos = v => hoja() + '\nMerida-Efectivo Venezuela,1,5,1,5,,ve,USD,Dólar,' + v + ',4,El Vigia +3$ domicilio,,,,';
  const t0 = ec('2026-12-22', '09:00'), f1 = await vuelta([], t0, dos(7));
  const suyas = f1.filter(f => /^Merida/.test(f.pais));
  chk(suyas.map(f => f.pais).join('|') === 'Merida-Efectivo Venezuela (Merida)|Merida-Efectivo Venezuela (El Vigia)' && f1.some(f => f.pais === 'Caracas-Efectivo Venezuela'), 'un estado con dos ciudades: cada una con su nombre; las demas igual', f1.map(f => f.pais));
  const prev = guardar(f1, t0);
  chk((await vuelta(prev, ec('2026-12-22', '11:00'), dos(7))).length === 0, '   ...con tasas distintas no anota cambios que no hubo');
  const c = await vuelta(prev, ec('2026-12-22', '11:00'), dos(8));
  chk(c.length === 1 && /El Vigia/.test(c[0].pais), '   ...y si cambia una, guarda solo esa', c);
  const vieja = guardar([Object.assign({}, f1.find(f => /Vigia/.test(f.pais)), { pais: 'Merida-Efectivo Venezuela', dia: '2026-12-21' })], ec('2026-12-21', '09:00'));
  const v = await resp('tasa del efectivo en el vigia ayer', vieja.concat(prev)), m = await resp('tasa del efectivo en Venezuela ayer', vieja.concat(prev));
  chk(/El Vigia/.test(v) && !/\(Merida\)|Caracas/.test(v), '"efectivo en El Vigía": solo esa', v);
  chk(/\(Merida\)/.test(m) && /El Vigia/.test(m) && /Caracas/.test(m) && !/\*Merida-Efectivo Venezuela:/.test(m), '"efectivo en Venezuela": todas, sin repetir la fila vieja sin ciudad', m);
}

console.log('\n=== 4) Cableado ===');
{
  const s = (w, n) => (w.connections[n] || { main: [[]] }).main[0].map(x => x.node).join();
  chk(s(wf, 'Cada 2 Horas') === 'Leer Hoja' && s(wf, 'Leer Hoja') === 'Leer Historial' && s(wf, 'Leer Historial') === 'Que Cambio' && s(wf, 'Que Cambio') === 'Guardar en Historial', 'Historial de tasas: la cadena completa');
  chk(nodo(wf, 'Cada 2 Horas').parameters.rule.interval[0].expression === '0 0 7-23/2 * * *', 'cada 2 horas, de 7 am a 11 pm');
  chk(wf.nodes.every(n => !/supabase/.test(n.type) || ['getAll', 'create'].includes(n.parameters.operation)), 'nunca borra ni cambia lo guardado');
  const h = nodo(wfA, 'Historial de Tasas');
  chk(h.parameters.operation === 'getAll' && h.parameters.tableId === 'historial_tasas', 'el bot de ordenes solo lee el historial');
  const filtro = p => new Function('$', 'return ' + h.parameters.filterString.replace(/^=\{\{|\}\}$/g, ''))(() => ({ first: () => ({ json: p }) }));
  chk(filtro({ pedido: 'cuenta' }) === 'id=eq.-1' && filtro({ pedido: 'tasa_historial', rango: { desde: D12, hasta: D12 } }) === 'dia=gte.2026-11-12&dia=lte.2026-12-12&order=id.asc', '   ...y solo si lo preguntan', filtro({ pedido: 'cuenta' }));
  const f = (readFileSync('historial_tasas.js', 'utf8').replace(/\r\n/g, '\n')).trimEnd();
  chk([que, entC, arm].every(c => c.replace(/\r\n/g, '\n').includes(f)), 'los tres nodos llevan historial_tasas.js tal cual');
}
console.log(fallos ? 'FALLARON ' + fallos : 'TODO OK');
process.exit(fallos ? 1 : 0);
