// 31/12 (pedido de Kelvin): llega deposito y cuenta, pero hoy no hay esa moneda (detal). Recorre los nodos reales de los workflows.
// Datos INVENTADOS. Correr con:  node test_espera_moneda.mjs
import { readFileSync } from 'fs';
const lee = f => JSON.parse(readFileSync(f, 'utf8').replace(/^\uFEFF/, ''));
const IA = lee('workflow_ia_atencion.json'), PUB = lee('workflow_operacion_publicar.json'), NOCHE = lee('workflow_liberar_noche.json'), AV = lee('workflow_avisos_cuentas.json');
const nodo = (w, n) => { const x = w.nodes.find(y => y.name === n); if (!x) throw new Error('no existe ' + n); return x; };
const cod = (w, n) => nodo(w, n).parameters.jsCode;
let f = 0; const chk = (c, t, d = '') => { if (!c) f++; console.log('  ' + (c ? 'OK   ' : 'FALLO') + ' ' + t + (c ? '' : ' -> ' + (typeof d === 'string' ? d : JSON.stringify(d)))); };
const reloj = ms => class extends Date { constructor(...a){ if (a.length) super(...a); else super(ms); } static now(){ return ms; } };
const JID = '593990000001@s.whatsapp.net', DIA = Date.parse('2026-11-20T19:00:00Z'), DE_NOCHE = Date.parse('2026-11-21T04:00:00Z'), TRANSF = '593961230380-1601657528@g.us', ORD = '120363415347753453@g.us';
const TASAS = ['Pais,Tasa Envio,Margen Envio,Tasa Recibo,Margen Recibo,Codigo,Moneda,País activo', 'Ecuador,1,0,1,0,USD,Dolares,Si', 'Colombia,3600,5,3700,5,COP,Pesos,Si', 'Venezuela,1000,5,1100,5,VES,Bolivares,Si', 'Chile,900,5,950,5,CLP,Pesos,No'].join('\n');
const T0 = (jsons) => jsons.map(json => ({ json }));
// corre un nodo de codigo con las tablas d (nombre -> lista de json)
const correr = (w, n, d, entra, ahora = DIA, sd = {}) => new Function('$', '$input', '$getWorkflowStaticData', 'Date', cod(w, n))(
  x => { if (!(x in d)) throw new Error('nodo inesperado ' + x); return { first: () => T0(d[x])[0] || { json: {} }, all: () => T0(d[x]), item: T0(d[x])[0] }; },
  { first: () => T0(entra || [{}])[0], all: () => T0(entra || [{}]) }, () => sd, reloj(ahora)).map(i => i.json);
const FOTO = '[El cliente envio un COMPROBANTE de pago (imagen), datos leidos: Monto: $20.00, Moneda: USD, Banco: Banco Pichincha, Referencia: 77770001 Huella: aaaa1111bbbb2222]';
const BS = 'Pago movil\nBanesco 0134\n04120000000\nV 11111111\nAna Prueba\n', COP = 'Nequi Colombia\n3000000000\nLuis Prueba\n';
const dicho = (m, t = DIA) => JSON.stringify({ dia: new Date(t - 5 * 3600000).toISOString().slice(0, 10), m });
const SIN_BS = { Venezuela: { e: 'no', t: 1 } };

const AsyncF = Object.getPrototypeOf(async function(){}).constructor;
const corr2 = async (n, d, entra, ahora) => (await new AsyncF('$', '$input', '$getWorkflowStaticData', 'Date', cod(AV, n))(
  x => { if (!(x in d)) throw new Error('nodo inesperado ' + x); return { first: () => T0(d[x])[0] || { json: {} }, all: () => T0(d[x]) }; },
  { first: () => T0(entra)[0], all: () => T0(entra) }, () => ({}), reloj(ahora)) || []).map(i => i.json);
// Del mensaje del cliente a lo que se publica y se guarda
function pedido(mensajes, { m = SIN_BS, ahora = DIA, filas = [], op = null, ia = 'Listo, recibido! Procesamos tu remesa enseguida ✅' } = {}){
  const sd = {}, llega = { mensajes, jid: JID, mensajeCombinado: mensajes.map(x => x.texto).join('\n'), nombreCargado: 'Ana Prueba', body: { data: { key: { remoteJid: JID }, pushName: 'Ana Prueba' } } };
  const d = { 'Consultar Tasas': [{ data: TASAS }], 'Consultar Cuentas': [{ data: 'Pais,Metodo,Disponible,Datos,Notas,Tipo\nEcuador,Banco,si,"*CUENTA AUTORIZADA*\n000-111",,' }], 'Cuando lo Llama el Bot': [llega], 'Redis Leer Monedas': [{ monedas: dicho(m, ahora) }],
    'Redis Leer Operacion': [{ operacion: op }], 'Consultar Operaciones WhatsApp': filas, 'Ids por Revisar': [], 'Redis Leer Borrados': [], 'Consultar Cliente': [{}], 'Consultar Mayorista': [{}], 'Redis Leer Modo Admin': [{}] };
  d['Code in JavaScript'] = correr(IA, 'Code in JavaScript', d, null, ahora, sd);
  const ro = correr(IA, 'Revisar Operacion', d, null, ahora, sd)[0];
  d['Revisar Operacion'] = [ro];
  const r = { ro, op: ro.operacionNueva, respuesta: correr(IA, 'Respuesta Final', d, [{ output: ia }], ahora, sd)[0].output };
  r.noche = correr(IA, 'Armar Filas Noche', d, null, ahora, sd);
  const ap = correr(IA, 'Detectar Aprobación', d, null, ahora, sd)[0];
  if (ap){
    const p = { 'Cuando lo Llama el Bot': [ap], 'Leer Grupos de Pais': [{ tipo: 'destino', nombre: 'COLOMBIA', grupo_jid: '777@g.us', activo: true }], 'Enviar Imagen Grupo': [{ key: { id: 'FOTO' } }] };
    r.cuentas = p['Separar Cuentas'] = correr(PUB, 'Separar Cuentas', p, null, ahora);
    p['Enviar Cuenta Grupo'] = r.cuentas.map((x, i) => ({ key: { id: 'PUB' + i } }));
    r.filas = correr(PUB, 'Armar Fila Supabase', p, null, ahora);
    r.sticker = !(ap.sinMoneda || []).length;
  }
  return r;
}
const juntos = t => [{ id: 'M1', texto: FOTO }, { id: 'M2', texto: t }];
const FRASE = 'Recibido ✅ En este momento no tenemos bolívares. Apenas actualicemos la tasa te informamos y procesamos tu transferencia 🙏';

console.log('=== 1) deposito y cuenta, y no hay bolivares ===');
const a = pedido(juntos(BS + '20$'));
chk(a.ro.estadoOperacion === 'completo' && a.respuesta === FRASE, 'el cliente recibe el aviso, aunque la IA diga "Listo, recibido"', a.respuesta);
chk(!a.sticker, 'sin el sticker de PEDIDO APROBADO');
chk(a.cuentas.length === 1 && !a.cuentas[0].grupo && a.cuentas[0].cuenta.startsWith('⏳ No hay bolívares, el cliente ya está avisado\nAna Prueba - $20'), 'el pedido va igual al grupo, con la nota', a.cuentas);
chk(a.filas[0].estado === 'en_proceso' && a.filas[0].cuentas[0].esperaMoneda.id === 'Venezuela' && a.filas[0].cuentas[0].esperaMoneda.jid === JID, 'queda marcado en Supabase', a.filas[0]);
const conSi = pedido(juntos(BS + '20$'), { m: { Venezuela: { e: 'si', t: 1 } } });
chk(/^Listo, recibido!/.test(conSi.respuesta) && conSi.sticker && !/⏳/.test(conSi.cuentas[0].cuenta) && !conSi.filas[0].cuentas[0].esperaMoneda, 'si hay, todo como siempre', conSi.respuesta);
chk(pedido(juntos(BS + '20$'), { m: {} }).sticker, 'si nadie dijo nada y la hoja esta en Si, como siempre');
chk(pedido(juntos(BS + '20$'), { m: { Venezuela: { e: 'si', t: 1, lado: { detal: 'si', mayor: 'no' } } } }).sticker, '"no hay bs al mayor" no toca al detal');
chk(pedido(juntos(BS + '20$'), { m: { Venezuela: { e: 'si', t: 1, lado: { detal: 'no', mayor: 'si' } } } }).respuesta === FRASE, '"si hay bs solo al mayor": al detal se le avisa que no');
chk(pedido(juntos(COP + '20$')).sticker, 'cuenta de Colombia, y lo que falta es bs: normal');
const e = pedido(juntos('Efectivo en Caracas Venezuela\nAna Prueba\nV 11111111\n04120000000\n20$'));
chk(!e.ro.sinMoneda.length, 'el efectivo de Venezuela no es lo mismo que los bolivares', e.ro.sinMoneda);

console.log('=== 2) cualquier otro pais ===');
const sinCol = pedido(juntos(COP + '20$'), { m: { Colombia: { e: 'no', t: 1 } } });
chk(/no tenemos pesos colombianos/.test(sinCol.respuesta) && sinCol.cuentas[0].grupo === '777@g.us' && sinCol.cuentas[0].cuenta.startsWith('⏳ No hay pesos colombianos') && /BS NUEVO/.test(sinCol.cuentas[0].cuenta) && !/⏳/.test(sinCol.cuentas[0].copiaDetal), 'Colombia: la nota va en el grupo de Colombia', sinCol.cuentas);
const chile = pedido(juntos('Banco Estado Chile\nCuenta rut 11111111\nLuis Prueba\n20$'), { m: {} });
chk(/no tenemos pesos chilenos/.test(chile.respuesta), 'Chile en "No" en la hoja, sin decirlo en el grupo', chile.respuesta);
const mixto = pedido(juntos(BS + '10$\n\n' + COP + '10$'));
chk(/no tenemos bolívares\. Apenas .* procesamos esa transferencia 🙏 Lo demás ya lo estamos procesando ✅$/.test(mixto.respuesta) && mixto.cuentas.length === 2 && mixto.filas.filter(x => x.cuentas[0].esperaMoneda).length === 1, 'dos cuentas y solo falta una moneda', mixto.respuesta + JSON.stringify(mixto.cuentas));

console.log('=== 3) solo el deposito ===');
const paraVe = pedido([{ id: 'M1', texto: FOTO }, { id: 'M0', texto: 'es para Venezuela' }]);
chk(paraVe.ro.estadoOperacion === 'falta_cuenta' && /Si es para Venezuela, en este momento no tenemos bolívares/.test(paraVe.ro.notaIA) && /cuenta destino/.test(paraVe.ro.fraseNota), 'si dijo el pais, se le avisa al pedirle la cuenta', paraVe.ro.notaIA);
const vieja = { id: 5, creado: new Date(DIA - 5 * 86400000).toISOString(), estado: 'enviada', whatsapp: '593990000001', id_msg_captura: 'V', cuentas: [{ texto: BS, monto: 5 }], capturas: [] };
chk(/Si es para Venezuela/.test(pedido([{ id: 'M1', texto: FOTO }], { filas: [vieja] }).ro.notaIA), 'si siempre envia a Venezuela, tambien');
chk(!/no tenemos/.test(pedido([{ id: 'M1', texto: FOTO }]).ro.notaIA), 'si no se sabe a donde va, no se adivina');
const luego = pedido([{ id: 'M3', texto: BS + '20$' }], { op: paraVe.op });
chk(luego.respuesta === FRASE && !luego.sticker, 'y cuando manda la cuenta, el aviso completo', luego.respuesta);

console.log('=== 4) pregunta despues, o corrige la cuenta ===');
const filaA = Object.assign({ id: 60, creado: new Date(DIA).toISOString() }, a.filas[0]);
const y = pedido([{ id: 'M5', texto: 'ya salio?' }], { filas: [filaA], ahora: DIA + 60 * 60000 });
chk(/ESPERANDO MONEDA/.test(y.ro.contextoOperaciones) && /no tenemos bolívares/.test(y.respuesta), '"¿ya salio?": no le dice que ya va', y.respuesta);
const corr = pedido([{ id: 'M6', texto: 'esa no es la cuenta, es esta\n' + BS.replace('04120000000', '04120000009') + '20$' }], { filas: [filaA], ahora: DIA + 5 * 60000 });
chk(corr.ro.estadoOperacion === 'correccion' && corr.ro.correccion.esperaMoneda && corr.ro.correccion.esperaMoneda.id === 'Venezuela', 'la cuenta corregida sigue esperando', corr.ro.estadoOperacion);

console.log('=== 5) de noche ===');
const n = pedido(juntos(BS + '20$'), { ahora: DE_NOCHE });
chk(n.respuesta === FRASE && n.noche.length === 1 && n.noche[0].cuentas[0].esperaMoneda.id === 'Venezuela', 'el mismo aviso, y la fila en espera queda marcada', n.respuesta);
const abrir = fila => correr(NOCHE, 'Agrupar Operaciones', { 'Leer Grupos de Pais': [] }, [fila])[0];
const noc = abrir(Object.assign({ id: 70, creado: new Date(DE_NOCHE).toISOString() }, n.noche[0]));
chk(noc.espera === true && noc.filas[0].cuenta.startsWith('⏳ No hay bolívares') && nodo(NOCHE, '¿Espera Moneda?'), 'al abrir sale con la nota y sin sticker', noc);
const quieta = JSON.parse(JSON.stringify(n.noche[0])); delete quieta.cuentas[0].esperaMoneda;
chk(!abrir(Object.assign({ id: 70 }, quieta)).espera, 'si ya dijeron que hay, sale normal');

console.log('=== 6) "si hay bs" en el grupo de ordenes ===');
async function dicen(texto, filas, { ahora = DIA, falla = [], supaMal } = {}){
  const d = { 'Consultar Tasas': [{ data: TASAS }], 'Consultar Cuentas': [{ data: '' }], 'Redis Leer Monedas': [{ monedas: dicho(SIN_BS, ahora) }], 'Pedidos de Moneda': [] };
  d['Entender Pedido'] = await corr2('Entender Pedido', d, [{ texto, msgId: 'M', jid: ORD, ordenes: true }], ahora);
  if (!d['Entender Pedido'].length) return null;
  if (d['Entender Pedido'][0].pedido === 'preguntaIA') return null;
  const r = d['Armar Respuesta'] = await corr2('Armar Respuesta', d, [{}], ahora);
  if (!r.length) throw new Error(texto + JSON.stringify(d['Entender Pedido']));
  const nada = { avisar: r[0].avisar, texto: r[0].texto, clientes: [], notas: [], quedan: filas };
  if (!(r[0].avisar || []).length) return nada;
  const arm = d['Armar Avisos'] = await corr2('Armar Avisos', d, filas.length ? filas : [{}], ahora);
  if (!arm.length) return nada;
  const quedan = filas.map(x => { const z = arm.find(q => q.filaId === x.id); return z && !supaMal ? Object.assign({}, x, { cuentas: z.cuentas }) : x; });
  const cl = d['Clientes por Avisar'] = await corr2('Clientes por Avisar', d, supaMal ? [{ error: 'x' }] : arm.map(z => ({ id: z.filaId })), ahora);
  const notas = await corr2('Notas de los Grupos', d, cl.length ? cl.map((c, i) => falla.includes(i) ? { error: 'x' } : { key: { id: 'W' + i } }) : [{ error: 'x' }], ahora);
  return { avisar: r[0].avisar, texto: r[0].texto, clientes: cl, notas, quedan };
}
const luis = Object.assign({}, JSON.parse(JSON.stringify(filaA)), { id: 61, whatsapp: '593990000002', nombre_cliente: 'Luis Prueba' });
luis.cuentas[0].monto = 10; luis.cuentas[0].esperaMoneda.jid = '593990000002@s.whatsapp.net';
const sinMarca = JSON.parse(JSON.stringify(filaA)); sinMarca.id = 62; delete sinMarca.cuentas[0].esperaMoneda;
const pagada = Object.assign({}, filaA, { id: 63, estado: 'enviada' }), borrada = Object.assign({}, filaA, { id: 64, notas: 'CUENTA BORRADA por el cliente' });
const colF = Object.assign({ id: 65 }, JSON.parse(JSON.stringify(sinCol.filas[0])));
const todas = [filaA, luis, sinMarca, pagada, borrada, colF];
const s = await dicen('si hay bs', todas);
chk(s.clientes.length === 2 && s.clientes[0].numero === JID && s.clientes[0].texto === '¡Buenas noticias! 🙌 Ya tenemos bolívares. Tu transferencia sale en un momento y por aquí te paso el comprobante 🙏', 'solo a los que esperaban bs y no se han pagado', s.clientes);
chk(s.notas.length === 2 && s.notas[0].number === TRANSF && /^✅ Ya hay bolívares, se puede pagar:\n• Ana Prueba \$20\n• Luis Prueba \$10$/.test(s.notas[0].text), 'la nota en transferir', s.notas);
chk(s.notas[1].number === ORD && s.notas[1].text === '📣 Le avisé a 2 clientes que esperaban: Ana Prueba $20 y Luis Prueba $10.', 'y en ordenes dice a quien le aviso', s.notas[1]);
chk((await dicen('si hay bs', s.quedan)).clientes.length === 0, 'si lo dicen otra vez, a nadie dos veces');
chk((await dicen('si hay bs solo al mayor', todas)).clientes.length === 0 && (await dicen('no hay bs', todas)).clientes.length === 0 && (await dicen('si hay venezuela solo recibir', todas)).clientes.length === 0, '"solo al mayor", "no hay" y "solo recibir": a nadie');
const c = await dicen('si hay Colombia', todas);
chk(c.clientes.length === 1 && /pesos colombianos/.test(c.clientes[0].texto) && c.notas[0].number === '777@g.us', 'Colombia: la nota va al grupo de Colombia', c);
const t = await dicen('si hay todas', todas);
chk(t.clientes.length === 2 && /Ya tenemos bolívares y pesos colombianos\. Tus transferencias salen/.test(t.clientes[0].texto), '"si hay todas": un solo mensaje por cliente', t.clientes);
const mal = await dicen('si hay bs', todas, { falla: [1] });
chk(/Le avisé a 1 cliente que esperaba: Ana Prueba \$20\.\n⚠️ No pude avisarle a Luis Prueba \$10/.test(mal.notas[1].text), 'si WhatsApp falla con uno, lo dice', mal.notas);
const sup = await dicen('si hay bs', todas, { supaMal: true });
chk(!sup.clientes.length && sup.notas.length === 1 && /2 pedidos que esperaban quedaron sin aviso/.test(sup.notas[0].text), 'si Supabase falla, no se avisa a medias y lo dice', sup.notas);
const nocheS = await dicen('si hay bs', [Object.assign({ id: 70 }, n.noche[0])], { ahora: DE_NOCHE });
chk(/sale mañana a partir de las 9:00 am/.test(nocheS.clientes[0].texto) && nocheS.notas.length === 1, 'si ya cerramos, le dice cuando sale (y sin nota: todavia no esta en el grupo)', nocheS);
chk((await dicen('si hay bs', [])).clientes.length === 0, 'si nadie esperaba, no manda nada mas');

console.log('=== 7) "Buen día" antes de la orden ===');
for (const x of ['Buen día, No hay ninguna moneda', 'Buen dia no hay bs', 'Buenos días, si hay bs', 'Feliz tarde, si hay todas', 'Buen día 👋\nHay:\nColombia\nPerú', 'Buen día, no hay efectivo Venezuela']){ const r = await dicen(x, []); chk(r && /Anotado|efectivo/i.test(r.texto), x.replace(/\n/g, ' / '), r && r.texto); }
chk(!(await dicen('Buen día', [])) && !(await dicen('Buen día a todos', [])), 'el saludo solo no es una orden');

console.log(f ? '\n' + f + ' FALLOS' : '\nTODO OK');
process.exit(f ? 1 : 0);
