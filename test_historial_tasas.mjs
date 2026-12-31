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
console.log('\n=== 5) "Dame las tasas de hoy" y la imagen (30/12) ===');
const { leerFoto } = await import('./src/datosFoto.js');
{
  const HOY = '2026-12-23', AYER = '2026-12-22';
  for (const [t, dia, modo, img] of [
    ['dame las tasas de hoy', HOY, '', false], ['tasas de hoy', HOY, '', false], ['dame las tazas de hoy', HOY, '', false], ['historial de tasas de hoy', HOY, '', false],
    ['dame las tasas que yo tenía hoy antes de pasar no hay', HOY, '', false], ['dame las tasas que tenia hoy antes de poner no hay', HOY, '', false], ['tasas de hoy al mayor', HOY, 'mayor', false],
    ['dame la imagen de hoy al detal', HOY, 'detal', true], ['la imagen de las tasas de ayer', AYER, '', true], ['pásame la imagen del 12 al mayor', D12, 'mayor', true],
    ['mándame la foto de la pizarra de ayer al detal', AYER, 'detal', true], ['dame la imagen de las tasas', HOY, '', true]]){
    const r = await ent(t);
    chk(r && r.pedido === 'tasa_historial' && r.rango.desde === dia && r.rango.hasta === dia && r.modo === modo && !!r.imagen === img, '"' + t + '"', r);
  }
  for (const t of ['la foto del deposito de ayer', 'dame la imagen del comprobante de hoy', 'tasa de hoy Colombia', 'pizarra detal', 'cuanto ganamos hoy', 'si hay todas', 'no hay bs', 'tasa Colombia mayor de hoy']){
    const r = await ent(t); chk(!r || r.pedido !== 'tasa_historial', '"' + t + '" no es esto', r);
  }
  const m = {}; await ent('dame la imagen de hoy al detal', m);
  const s = await ent('y la de ayer', m), y = await ent('y al mayor', m);
  chk(s.imagen && s.rango.desde === AYER && s.modo === 'detal' && y.imagen && y.modo === 'mayor' && y.rango.desde === AYER, 'despues de una imagen, "y la de ayer" y "y al mayor" son otra imagen', [s, y]);

  // todo apagado en la hoja y la foto de anoche guardada
  const apagada = v => hoja(v).split('\n').map((l, i) => l + (i ? ',No' : ',País activo')).join('\n');
  const previas = guardar(await vuelta([], ec(AYER, '23:00')), ec(AYER, '23:00'));
  const pide = async (texto, filas, csv) => { const p = await ent(texto);
    return correr(arm, { ahora: AHORA, tablas: Object.assign({ 'Entender Pedido': [p], 'Historial de Tasas': filas }, csv === undefined ? {} : { 'Consultar Tasas': [{ data: csv }] }) }); };
  const t = (await pide('dame las tasas de hoy', previas, apagada()))[0].texto;
  console.log(t.replace(/^/gm, '      | '));
  chk(/\*Colombia:\* detal \*3[.,]?880/.test(t) && /recibo 3[.,]?914.* \/ 3[.,]?876/.test(t) && !/anotada el/.test(t) && !/cambió/.test(t), 'con todos los paises en No: las tasas de hoy, con las de recibir', t);
  const c = (await pide('dame las tasas de hoy', previas, apagada(4050)))[0].texto;
  chk(/3[.,]?928/.test(c) && /cambió ese día/.test(c), 'si la hoja cambio hace un rato (el historial aun no paso): la nueva', c);
  const g = (await pide('dame las tasas de hoy', previas, '<html>error</html>'))[0].texto;
  chk(/3[.,]?880/.test(g) && /anotada el 22\/12/.test(g), 'si Google no contesta: lo guardado, diciendo de cuando es', g);
  const a = (await pide('tasas de ayer', previas, apagada(4050)))[0].texto;
  chk(/3[.,]?880/.test(a) && !/3[.,]?928/.test(a), 'las de ayer no se mezclan con las de ahora', a);

  const f = await pide('dame la imagen de hoy al detal', previas, apagada());
  const d = f[0].foto && leerFoto(f[0].foto.split('#/imagen/')[1]);
  chk(f.length === 1 && d && d.dia === HOY && d.fecha === '23/12/2026' && d.modo === 'detal' && d.filas.map(x => x.pais.nombre).join() === 'Colombia,Venezuela,Europa', 'la imagen: los paises de la pizarra (sin Zelle, efectivo ni lo que no tiene tasa)', d || f);
  const co = d.filas[0];
  chk(co.tasaEnvio === 3880 && co.tasaRecibo === 3914 && co.tasaEnvioVIP === 3900 && co.tasaMayorRST === 0 && co.pais.codigo === 'COP' && co.pais.iso2 === 'co', '   ...con sus tasas de detal', co);
  const dos = await pide('la imagen de las tasas de ayer', previas, apagada(4050)), dm = leerFoto(dos[1].enlace.split('#/foto/')[1]);
  chk(dos.length === 2 && dos.map(x => x.modo).join() === 'detal,mayor' && dm.filas[0].tasaEnvio === 3920 && dm.filas[0].tasaMayorRST === 3940 && dm.filas[0].tasaMayorVol === 3960 && dm.dia === AYER, 'sin decir detal o mayor: las dos, con las tasas de ese dia', dm);
  const muchos = apagada() + '\n' + ['Perú', 'Chile', 'Argentina', 'Uruguay', 'Brasil', 'México', 'Paraguay', 'Guatemala'].map(n => n + ',10,5,11,5,,,,,4,4,,,,,,No').join('\n');
  const v = await pide('imagen de hoy al mayor', previas, muchos);
  chk(v.length === 2 && /parte 1 de 2/.test(v[0].texto) && leerFoto(v[0].foto.split('#/imagen/')[1]).filas.length === 9 && leerFoto(v[1].foto.split('#/imagen/')[1]).filas.length === 2 && leerFoto(v[0].enlace.split('#/foto/')[1]).filas.length === 11, 'mas de 9 paises: dos partes, como la app');
  chk(leerFoto(v[0].foto.split('#/imagen/')[1]).filas.concat(leerFoto(v[1].foto.split('#/imagen/')[1]).filas).some(x => x.pais.nombre === 'México'), '   ...y las tildes llegan bien');
  chk(leerFoto('abc') === null && leerFoto(undefined) === null && leerFoto(f[0].foto.split('#/imagen/')[1].slice(0, 90)) === null, 'un enlace cortado no dibuja nada');
  chk(/un solo día/.test((await pide('imagen de las tasas del 12/12 al 15/12', previas, apagada()))[0].texto), 'varios dias: pregunta cual');
  chk(/No tengo tasas guardadas/.test((await pide('imagen de hoy al detal', [{}], ''))[0].texto), 'sin nada guardado: lo dice, no manda una imagen vacia');
  const tg = guardar([Object.assign({}, previas[0], { dia: HOY, hora_ec: '10:00', tasa_detal: 3977, tasa_recibo_detal: null, tasa_recibo_mayor: null, fuente: 'telegram_tasas' })], ec(HOY, '10:00'));
  chk(leerFoto((await pide('imagen de hoy al detal', previas.concat(tg)))[0].foto.split('#/imagen/')[1]).filas.find(x => x.pais.nombre === 'Colombia').tasaRecibo === 3914, 'cambiada por Telegram: conserva la ultima de recibir');

  const piz = (await pide('pizarra detal', previas, apagada()))[0].texto;
  chk(/todos los países en \*No\*/.test(piz) && /tasas de hoy al detal/.test(piz), 'la pizarra con todo en No dice como pedirlas', piz);
  const vias = (await pide('Pásame la taza de Colombia, enviar y recibir al Mayor', previas, hoja()))[0].texto;
  console.log(vias.replace(/^/gm, '      | '));
  chk(/1 USD = \*3[.,]?920/.test(vias) && /1 USD = \*3[.,]?876/.test(vias) && !/DETAL/.test(vias), '"enviar y recibir": las dos, y las dos por 1 USD', vias);
  const rec = (await pide('Es la tasa de recibir en Colombia y pagamos en Ecuador', previas, hoja()))[0].texto;
  chk(/1 USD = \*3[.,]?914/.test(rec) && !/0[.,]000/.test(rec), 'la de recibir va por 1 USD, no 0,00028', rec);

  // si la foto no sale, va el enlace
  const enl = nodo(wfA, 'Enlace si Fallo la Foto').parameters.jsCode;
  const tras = async salidas => new AsyncFunction('$input', '$', enl)({ all: () => salidas.map(json => ({ json })) }, () => ({ all: () => dos.map(json => ({ json })) }));
  chk((await tras([{ key: { id: 'A' } }, { key: { id: 'B' } }])).length === 0, 'si las fotos salieron no escribe nada mas');
  const e1 = await tras([{ key: { id: 'A' } }, { error: 'x' }]);
  chk(e1.length === 1 && e1[0].json.texto.includes('#/foto/') && /MAYOR/.test(e1[0].json.texto) && e1[0].json.jid === ORD, 'si una falla: el enlace de esa', e1);
  const sg = n => wfA.connections[n].main.map(o => o.map(x => x.node).join()).join('|');
  chk(sg('¿Es Moneda?') === '¿Cambia la Hoja?|¿Es Imagen?' && sg('¿Es Imagen?') === 'Tomar Foto|Mensajes a Enviar' && sg('Tomar Foto') === 'Foto a Texto' && sg('Foto a Texto') === 'Mandar Foto' && sg('Mandar Foto') === 'Enlace si Fallo la Foto' && sg('Enlace si Fallo la Foto') === 'Mensajes a Enviar', 'el camino de la foto');
}
console.log(fallos ? 'FALLARON ' + fallos : 'TODO OK');
process.exit(fallos ? 1 : 0);
