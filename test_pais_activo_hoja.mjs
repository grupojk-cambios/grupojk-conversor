// Prueba de "EL GRUPO DE ORDENES CAMBIA LA HOJA" (Kelvin, 23/12): "si hay Argentina" -> Si, "no hay Argentina" -> No, "solo envío", "solo recibir".
// Corre los nodos reales de "Avisos: pasar cuentas y tasas" con una hoja de MENTIRA en memoria, y lo que despues contesta con eso
// disponibilidad_jk.js (la copian el mayor y el detal). Tambien el recordatorio de cada mañana. No toca Google, Redis ni WhatsApp.
//
// Uso:  node test_pais_activo_hoja.mjs
import { readFileSync } from 'fs';
const leer = f => JSON.parse(readFileSync(f, 'utf8').replace(/^\uFEFF/, ''));
const wf = leer('workflow_avisos_cuentas.json'), rec = leer('workflow_recordar_apagados.json');
const nodo = (w, n) => w.nodes.find(x => x.name === n);
const AsyncFunction = Object.getPrototypeOf(async function(){}).constructor;
let fallos = 0;
const chk = (ok, etiqueta, detalle) => { if (!ok) fallos++; console.log('  ' + (ok ? 'OK   ' : 'FALLO') + ' ' + etiqueta + (ok ? '' : '  ->  ' + (typeof detalle === 'string' ? detalle : JSON.stringify(detalle)))); };
const reloj = ms => class extends Date { constructor(...a){ if (a.length) super(...a); else super(ms); } static now(){ return ms; } };
let memoriaN = {};
const correr = async (w, n, entrada, tablas, ahora) => (await new AsyncFunction('$input', '$', '$getWorkflowStaticData', 'Date', nodo(w, n).parameters.jsCode)(
  { first: () => ({ json: entrada[0] }), all: () => entrada.map(json => ({ json })) },
  x => { if (!(x in tablas)) throw new Error('Node "' + x + '" not executed'); const l = tablas[x].map(json => ({ json })); return { first: () => l[0], all: () => l }; },
  () => memoriaN, reloj(ahora)) || []).map(i => i.json);

const DIA = Date.parse('2026-11-24T10:00:00-05:00'), MIN = 60000, ORD = '120363415347753453@g.us', COL = 'País activo';
const hojaNueva = () => [['Argentina', 'No'], ['Chile', 'Solo Envio'], ['Colombia', 'Si'], ['Perú', ''], ['Venezuela', 'Si'], ['República Dominicana', 'No'], ['cuba', 'No'], ['Zelle', 'Si'], ['USDT', 'Si'],
  ['Merida-Efectivo Venezuela', 'Si']].map(([Pais, a], i) => ({ row_number: i + 2, Pais, 'Tasa Envio': '10', [COL]: a }));
const csv = h => 'Pais,Tasa Envio,' + COL + '\n' + h.map(f => [f.Pais, f['Tasa Envio'], f[COL]].join(',')).join('\n');

// Un mensaje de punta a punta. mundo = { hoja, publicada (lo que ya enseña Google), redis }
async function di(mundo, texto, ahora = DIA, o = {}){
  const ped = await correr(wf, 'Entender Pedido', [{ texto, msgId: 'M', jid: ORD, ordenes: true }], {}, ahora);
  if (!ped.length) return null;
  const T = { 'Entender Pedido': ped, 'Consultar Tasas': [{ data: mundo.publicada }], 'Consultar Cuentas': [{ data: '' }], 'Redis Leer Monedas': [{ monedas: mundo.redis }], 'Pedidos de Moneda': [] };
  let [r] = await correr(wf, 'Armar Respuesta', [{}], T, ahora);
  T['Armar Respuesta'] = [r];
  if (!r.guardar) return { ped: ped[0], texto: r.texto, escritos: [] };
  let escritos = [];
  if ((r.cambios || []).length){
    escritos = await correr(wf, 'Filas de la Hoja', o.sinLeer ? [{ error: 'x' }] : mundo.hoja, T, ahora);
    if (!o.falla) for (const e of escritos) for (const f of mundo.hoja) if (f.row_number === e.row_number) f[COL] = e[COL];
    T['Leer Hoja de Tasas'] = o.sinLeer ? [{ error: 'x' }] : mundo.hoja;
    [r] = await correr(wf, 'Revisar Hoja', T['Leer Hoja de Tasas'], T, ahora);
    T['Revisar Hoja'] = [r];
  }
  if (!o.redisMal) mundo.redis = r.guardar;
  const [c] = await correr(wf, 'Confirmar Moneda', [o.redisMal ? { error: 'x' } : {}], T, ahora);
  return { ped: ped[0], texto: c.texto, escritos, jid: c.jid };
}
const mundo = () => { const hoja = hojaNueva(); return { hoja, publicada: csv(hoja), redis: null }; };
const en = (m, p) => m.hoja.find(f => f.Pais === p)[COL];
const lib = new Function(readFileSync('src/motor.js', 'utf8').replace(/^export\s+/gm, '') + '\n' + readFileSync('disponibilidad_jk.js', 'utf8') + '\nreturn { conHojaJK, filasPaisActivoJK, monedasDeHoy, textoCerrado, textoMonedasIA, efectivoMayorHoy };')();
const estado = (m, ahora, id) => lib.conHojaJK(lib.monedasDeHoy(m.redis, ahora), lib.filasPaisActivoJK(m.publicada).filas, ahora)[id];

console.log('=== 1) Lo que se dice cambia la hoja ===');
for (const [t, pais, esp] of [['Si hay Argentina', 'Argentina', 'Si'], ['no hay Colombia', 'Colombia', 'No'], ['Si hay Perú solo envío', 'Perú', 'Solo Envio'], ['Si hay Colombia solo recibir', 'Colombia', 'Solo Recibo'],
  ['Si hay Chile', 'Chile', 'Si'], ['si hay republica dominicana', 'República Dominicana', 'Si'], ['si hay cuba', 'cuba', 'Si'], ['no hay usdt', 'USDT', 'No'], ['no hay bs', 'Venezuela', 'No'], ['Si hay Argentina $2000', 'Argentina', 'Si']]){
  const m = mundo(), antes = JSON.stringify(m.hoja.filter(f => f.Pais !== pais)), r = await di(m, t);
  chk(en(m, pais) === esp && JSON.stringify(m.hoja.filter(f => f.Pais !== pais)) === antes && r.texto.includes('✅ ' + pais + ' quedó en *' + esp + '*') && r.jid === ORD, '"' + t + '" -> ' + pais + ' en ' + esp + ', y ninguna otra fila', r);
}
{ const m = mundo(), r = await di(m, 'Hay:\nArgentina\nColombia $2000\nPerú solo envío\nVenezuela no');
  chk(['Argentina', 'Colombia', 'Perú', 'Venezuela'].map(p => en(m, p)).join() === 'Si,Si,Solo Envio,No' && en(m, 'cuba') === 'No' && en(m, 'Merida-Efectivo Venezuela') === 'Si', 'una lista cambia todos los que nombra, y el efectivo por ciudad no se toca', m.hoja); }
{ const m = mundo(), r = await di(m, 'Si hay Chile $500');
  chk(en(m, 'Chile') === 'Solo Envio' && /solo para enviar/.test(r.texto), '"hay Chile $500" habla del saldo: si estaba en Solo Envio, se queda', r); }
for (const t of ['ya no hay bs por hoy', 'usdt listo por hoy']){ const m = mundo(), a = JSON.stringify(m.hoja), r = await di(m, t); chk(!r.escritos.length && JSON.stringify(m.hoja) === a && /ya no hay/.test(r.texto), '"' + t + '": no toca la hoja', r); }
for (const t of ['hay argentina?', 'que moneda hay?']){ const m = mundo(), r = await di(m, t); chk(!r.escritos.length && /Apagados:\* Argentina/.test(r.texto), '"' + t + '": solo mira', r); }
{ const m = mundo(), r = await di(m, 'si hay Panamá'); chk(!r.escritos.length && /no hay fila de Panamá/.test(r.texto), 'un pais que no esta en la hoja: lo dice', r); }

console.log('=== 1b) "¿Qué países están activos?" (24/12): lo contesta la hoja, a cualquier hora ===');
{ const MADRUGADA = Date.parse('2026-12-24T02:12:00-05:00');
  for (const t of ['Que monedas están activas ahorita? O que pais?', 'Que país está activo ahorita? De "si hay"', '¿qué países están activos?', 'cuales paises estan apagados', 'que paises hay', 'países activos', 'dime los países disponibles', 'Argentina está activo?']){
    const m = mundo(), r = await di(m, t, MADRUGADA);
    chk(r && !r.escritos.length && /Activos:\* Colombia, Perú, Venezuela, Zelle, USDT, Efectivo Venezuela\n🔵 \*Solo envío:\* Chile\n🔴 \*Apagados:\* Argentina, República Dominicana, Cuba/.test(r.texto), '"' + t + '"', r); }
  const m = mundo(); m.hoja.find(f => /Merida/.test(f.Pais))[COL] = 'No'; m.publicada = csv(m.hoja);
  chk(/Apagados:\* .*Efectivo Venezuela/.test((await di(m, 'que paises estan activos', MADRUGADA)).texto), 'el efectivo apagado en todas las ciudades sale apagado');
  m.publicada = '<html>x</html>'; chk(/No pude leer la hoja/.test((await di(m, 'que paises estan activos', MADRUGADA)).texto), 'si Google falla, lo dice y no inventa');
  for (const t of ['que cuentas estan activas', 'que pais vendio mas ayer', 'cuantos clientes activos hay', 'que tasas hay hoy de cada pais', 'en que pais tenemos mas deudas?', 'la cuenta de Peru esta activa?']){
    const q = await correr(wf, 'Entender Pedido', [{ texto: t, msgId: 'M', jid: ORD, ordenes: true }], {}, MADRUGADA); chk(!q[0] || q[0].pedido !== 'moneda_ver', '"' + t + '": no es esto', q); } }

console.log('=== 2) Si algo falla, no dice que quedo ===');
{ const m = mundo(), r = await di(m, 'si hay Argentina', DIA, { falla: true });
  chk(/No pude cambiar la hoja[\s\S]*Argentina: \*Si\*/.test(r.texto) && !/✅ Argentina/.test(r.texto) && estado(m, DIA + MIN, 'Argentina').e === 'cerrado', 'Google no deja escribir: avisa, y sigue apagado', r); }
{ const m = mundo(), r = await di(m, 'no hay Colombia', DIA, { sinLeer: true }); chk(/No pude cambiar la hoja/.test(r.texto), 'no se pudo volver a leer: no afirma que quedo', r); }
{ const m = mundo(), r = await di(m, 'no hay Colombia', DIA, { redisMal: true }); chk(/✅ Colombia quedó en \*No\*/.test(r.texto) && /No lo pude anotar/.test(r.texto), 'Redis falla: dice que la hoja si cambio y lo del dia no', r); }
{ const m = mundo(); m.publicada = 'Pais,Tasa Envio\nArgentina,10'; const r = await di(m, 'si hay Argentina'); chk(!r.escritos.length && /Anotado ✅/.test(r.texto), 'sin la columna: como antes, solo hasta el cierre', r); }

console.log('=== 3) Lo que ven los clientes, mientras Google publica y despues ===');
{ const m = mundo(); await di(m, 'si hay Argentina');
  chk(estado(m, DIA + MIN, 'Argentina').e === 'si', 'recien encendida: vale al momento, aunque Google siga enseñando No');
  m.publicada = csv(m.hoja); chk(estado(m, DIA + 60 * MIN, 'Argentina').e === 'si', '   ...y despues, igual');
  m.hoja[0][COL] = 'No'; m.publicada = csv(m.hoja); chk(estado(m, DIA + 60 * MIN, 'Argentina').e === 'cerrado', '   ...si luego la apagan a mano en la hoja, manda la hoja'); }
{ const m = mundo(); await di(m, 'no hay bs'); let s = estado(m, DIA + MIN, 'Venezuela');
  chk(s.e === 'cerrado' && s.pronto && /De momento no tenemos bolívares, pero sí tendremos/.test(lib.textoCerrado('Venezuela', s)) && /De momento no tenemos bolívares/.test(lib.textoMonedasIA({ Venezuela: s })), '"no hay bs": apagado al momento, y ese dia le dice al cliente que si tendremos', s);
  m.publicada = csv(m.hoja); s = estado(m, DIA + 26 * 60 * MIN, 'Venezuela'); chk(s.e === 'cerrado' && !s.pronto, '   ...al otro dia sigue apagado por la hoja', s);
  m.hoja.find(f => f.Pais === 'Venezuela')[COL] = 'Si'; m.publicada = csv(m.hoja); chk(!estado(m, DIA + 60 * MIN, 'Venezuela'), '   ...y si el mismo dia lo encienden a mano, queda normal'); }
{ const m = mundo(); await di(m, 'si hay Colombia solo envío'); m.publicada = csv(m.hoja); chk(estado(m, DIA + 60 * MIN, 'Colombia').solo === 'envio', 'solo envio: igual en los bots');
  await di(m, 'si hay Colombia', DIA + 61 * MIN); chk(!estado(m, DIA + 62 * MIN, 'Colombia').solo && en(m, 'Colombia') === 'Si', '   ..."si hay Colombia" lo quita'); }

console.log('=== 4) Despues del cierre ===');
{ const NOCHE = Date.parse('2026-11-24T21:00:00-05:00'), m = mundo(), r = await di(m, 'no hay Colombia', NOCHE);
  chk(en(m, 'Colombia') === 'No' && /quedó en \*No\*/.test(r.texto) && /Ya estamos cerrados/.test(r.texto) && !JSON.parse(m.redis).m.Colombia, 'de noche: cambia la hoja, pero no anota lo del dia', r);
  const r2 = await di(m, 'ya no hay bs por hoy', NOCHE); chk(/Ya estamos cerrados/.test(r2.texto) && !r2.escritos.length, '   ..."ya no hay por hoy" de noche: nada'); }

console.log('=== 5) Los nodos de Google ===');
{ const u = nodo(wf, 'Cambiar País Activo'), l = nodo(wf, 'Leer Hoja de Tasas'), p = u.parameters;
  chk(p.operation === 'update' && p.columns.matchingColumns.join() === 'row_number' && p.sheetName.value === '0' && p.options.handlingExtraData === 'ignoreIt' && p.columns.mappingMode === 'autoMapInputData', 'cambia por el numero de fila, en la pestaña de tasas, sin crear columnas', p);
  chk(l.parameters.operation === 'read' && l.executeOnce === true && l.parameters.documentId.value === p.documentId.value, 'despues la vuelve a leer, una sola vez');
  const m = mundo(), r = await di(m, 'si hay Argentina'); chk(Object.keys(r.escritos[0]).join() === 'row_number,' + COL, 'solo manda la fila y "País activo": ninguna tasa', r.escritos); }

console.log('=== 5b) Solo al detal o solo al mayor (26/12) ===');
const deLado = (m, ahora, id, lado) => lib.conHojaJK(lib.monedasDeHoy(m.redis, ahora, lado), lib.filasPaisActivoJK(m.publicada).filas, ahora)[id];
const lados = (m, id, ahora = DIA + MIN) => ['detal', 'mayor'].map(l => (deLado(m, ahora, id, l) || { e: '-' }).e).join();
for (const [t, id, esp] of [['Si hay bs (solo al detal)', 'Venezuela', 'si,no'], ['si hay bs pero al detal, al mayor no hay', 'Venezuela', 'si,no'], ['si hay bs pero solo al detal', 'Venezuela', 'si,no'], ['Si hay usdt solo al mayor', 'BINANCE', 'no,si'],
  ['no hay zelle al mayor', 'ZELLE', '-,no'], ['no hay Colombia al detal', 'Colombia', 'no,-'], ['si hay Perú al detal', 'Perú', 'si,-'], ['ya no hay usdt al mayor por hoy', 'BINANCE', '-,agotado'], ['hay Colombia al detal y no al mayor', 'Colombia', 'si,no'], ['hay bs al detal y al mayor', 'Venezuela', 'si,si']]){
  const m = mundo(), a = JSON.stringify(m.hoja), r = await di(m, t);
  chk(lados(m, id) === esp && (/^si/i.test(t) || /^hay/.test(t) || (!r.escritos.length && JSON.stringify(m.hoja) === a)), '"' + t + '" -> detal,mayor = ' + esp, [lados(m, id), r]); }
for (const [pais, id] of [['bs', 'Venezuela'], ['usdt', 'BINANCE'], ['zelle', 'ZELLE'], ['Colombia', 'Colombia'], ['Perú', 'Perú'], ['Chile', 'Chile'], ['Argentina', 'Argentina'], ['Brasil', 'Brasil'], ['Bolivia', 'Bolivia'], ['Uruguay', 'Uruguay'], ['Paraguay', 'Paraguay'], ['México', 'México'], ['Europa', 'Europa'],
  ['Panamá', 'Panamá'], ['Cuba', 'Cuba'], ['Costa Rica', 'Costa Rica'], ['Nicaragua', 'Nicaragua'], ['Honduras', 'Honduras'], ['Guatemala', 'Guatemala'], ['República Dominicana', 'Dominicana']]){
  const m = mundo(), r = await di(m, 'Si hay ' + pais + ' (solo al detal)'), g = r && JSON.parse(m.redis).m[id];
  chk(g && g.e === 'si' && g.lado.detal === 'si' && g.lado.mayor === 'no', pais + ': solo al detal', r); }
{ const m = mundo(), r = await di(m, 'Si hay bs (solo al detal)');
  chk(en(m, 'Venezuela') === 'Si' && /bolívares: al \*detal\* \*sí hay\*, al \*mayor\* \*no hay\*/.test(r.texto) && !/Perú/.test(r.texto), 'lo confirma claro, y no nombra otro pais', r.texto);
  chk(lib.textoMonedasIA(lib.monedasDeHoy(m.redis, DIA + MIN, 'detal')) === '', 'el detal vende normal');
  await di(m, 'hay bs hasta 500$ al detal', DIA + 2 * MIN); let g = JSON.parse(m.redis).m.Venezuela; chk(g.max === 500 && g.lado.mayor === 'no', 'el limite al detal no le abre los bs al mayor', g);
  await di(m, 'entraron 300$ de bs', DIA + 3 * MIN); g = JSON.parse(m.redis).m.Venezuela; chk(g.max === 800 && g.lado.mayor === 'no', '"entraron" suma y tampoco', g);
  await di(m, 'si hay bs al mayor', DIA + 4 * MIN); chk(lados(m, 'Venezuela', DIA + 5 * MIN) === 'si,si' && !JSON.parse(m.redis).m.Venezuela.lado, 'despues llega al mayor: los dos'); 
  await di(m, 'no hay bs', DIA + 6 * MIN); chk(lados(m, 'Venezuela', DIA + 7 * MIN) === 'cerrado,cerrado' && en(m, 'Venezuela') === 'No', '"no hay bs" apaga los dos');
  await di(m, 'si hay bs al detal', DIA + 8 * MIN); chk(lados(m, 'Venezuela', DIA + 9 * MIN) === 'si,no' && en(m, 'Venezuela') === 'Si', 'y encenderlo solo al detal no abre el mayor');
  m.publicada = csv(m.hoja); chk(lados(m, 'Venezuela', DIA + 90 * MIN) === 'si,no', 'sigue igual cuando Google ya publico la hoja');
  m.hoja.find(f => f.Pais === 'Venezuela')[COL] = 'No'; m.publicada = csv(m.hoja); chk(lados(m, 'Venezuela', DIA + 95 * MIN) === 'cerrado,cerrado', 'un No a mano en la hoja manda sobre los dos'); }
{ const m = mundo(); await di(m, 'si hay Argentina al detal'); chk(lados(m, 'Argentina') === 'si,no' && en(m, 'Argentina') === 'Si', 'estaba apagada en la hoja: al mayor sigue sin haber'); }
{ const m = mundo(), r = await di(m, 'si hay Chile solo al detal'); chk(en(m, 'Chile') === 'Solo Envio' && deLado(m, DIA + MIN, 'Chile', 'detal').solo === 'envio' && deLado(m, DIA + MIN, 'Chile', 'mayor').e !== 'si', 'Chile estaba en Solo Envio: se queda asi', r); }
{ const m = mundo(), a = JSON.stringify(m.hoja), r = await di(m, 'si hay bs solo al detal', Date.parse('2026-11-24T21:00:00-05:00')); chk(/cerrados/.test(r.texto) && JSON.stringify(m.hoja) === a, 'de noche: no lo anota y lo dice', r); }
{ const ia = async (texto, text) => (await correr(wf, 'Armar Respuesta IA', [{ text }], { 'Entender Pedido': [{ texto, ordenes: true, msgId: 'M', jid: ORD }] }, DIA))[0].texto;
  chk(/No entendí esa orden y no anoté nada/.test(await ia('Si hay bs (solo al detal)', '*No hay Perú*')), 'la IA ya no contesta con un ejemplo');
  chk(await ia('¿hay cierre de ayer?', 'No hay cierre de ayer') === 'No hay cierre de ayer', '   ...una pregunta de verdad sale igual'); }

console.log('=== 5c) Todas de una vez, y el efectivo (28/12) ===');
// Una hoja como la de verdad: el efectivo repite "Pais", una fila por ciudad, y Ecuador no se toca
const COMPLETA = [['Argentina', 'No'], ['Chile', 'Solo Envio'], ['Brasil', 'Solo Recibo'], ['Colombia', 'Si'], ['Ecuador', 'Si'], ['Venezuela', 'No'], ['Perú', 'Si'], ['cuba', 'No'], ['Canadá', 'No'], ['Zelle', 'Si'], ['USDT', 'No'],
  ['Merida-Efectivo Venezuela', 'No', 'Merida'], ['Merida-Efectivo Venezuela', 'No', 'El Vigia'], ['Falcon-Efectivo Venezuela', 'Si', 'Coro/Punto Fijo'], ['Zulia-Efectivo Venezuela', 'Si', 'Maracaibo'], ['Anzoategui-Efectivo Venezuela', 'Si', 'ElTigre']];
const csvC = h => 'Pais,Tasa Envio,Ciudades,' + COL + '\n' + h.map(f => [f.Pais, f['Tasa Envio'], f.Ciudades, f[COL]].join(',')).join('\n');
const grande = () => { const hoja = COMPLETA.map(([Pais, a, Ciudades = ''], i) => ({ row_number: i + 2, Pais, 'Tasa Envio': '10', Ciudades, [COL]: a })); return { hoja, publicada: csvC(hoja), redis: null }; };
const foto = m => m.hoja.map(f => f[COL]).join(), EFE = 'No,No,Si,Si,Si';
const memG = {}, diM = (m, t, ahora, o) => { memoriaN = memG; return di(m, t, ahora, o).finally(() => { memoriaN = {}; }); };
{ const m = grande(), r = await diM(m, 'Si hay todas las monedas');
  chk(foto(m) === 'Si,Solo Envio,Solo Recibo,Si,Si,Si,Si,Si,Si,Si,Si,' + EFE, '"si hay todas": enciende todas, respeta solo envio y solo recibir, y no toca el efectivo', foto(m));
  chk(lados(m, 'Venezuela') === 'si,si' && lados(m, 'BINANCE') === 'si,si' && deLado(m, DIA + MIN, 'Chile', 'mayor').solo === 'envio' && !JSON.parse(m.redis).m.Ecuador, '   ...y los dos bots lo ven al momento');
  chk(r.texto.length < 900 && /\*Si:\* Argentina, Colombia/.test(r.texto), '   ...con una respuesta corta', r.texto); console.log(r.texto);
  m.publicada = csvC(m.hoja); await diM(m, 'no hay ninguna', DIA + 5 * MIN);
  chk(foto(m) === 'No,No,No,No,Si,No,No,No,No,No,No,' + EFE, '"no hay ninguna": apaga todas menos Ecuador', foto(m));
  m.publicada = csvC(m.hoja); await diM(m, 'hay todas', DIA + 26 * 60 * MIN);
  chk(foto(m) === 'Si,Solo Envio,Solo Recibo,Si,Si,Si,Si,Si,Si,Si,Si,' + EFE, '   ...y al encenderlas al otro dia, Chile y Brasil vuelven como estaban', foto(m)); }
{ const m = grande(); await di(m, 'si hay todas menos bs'); chk(foto(m).startsWith('Si,Solo Envio,Solo Recibo,Si,Si,No,Si') && lados(m, 'Venezuela') === 'cerrado,cerrado', '"todas menos bs"', foto(m)); }
for (const t of ['si hay todas las monedas, menos bolívares, menos Colombia, menos Ecuador', 'Si hay todas menos bolívares, Colombia y Ecuador', 'si hay todas\nmenos bs\nmenos Colombia y menos Ecuador', 'si hay todas menos bs, tampoco hay Ecuador, tampoco Colombia']){
  const m = grande(), r = await di(m, t); chk(foto(m) === 'Si,Solo Envio,Solo Recibo,No,Si,No,Si,Si,Si,Si,Si,' + EFE && /Ecuador no lo toqué/.test(r.texto), JSON.stringify(t) + ': apaga las dos y avisa que Ecuador no', [foto(m), r.texto]); }
{ const m = grande(), r = await di(m, 'si hay todas, menos bs, menos usdt'); chk(en(m, 'USDT') === 'No' && en(m, 'Venezuela') === 'No' && en(m, 'Colombia') === 'Si' && !/Ecuador/.test(r.texto), '"menos" repetido, sin Ecuador', r.texto); }
{ const m = grande(); await di(m, 'si hay todas, menos bs, menos efectivo, menos Colombia'); chk(foto(m) === 'Si,Solo Envio,Solo Recibo,No,Si,No,Si,Si,Si,Si,Si,No,No,No,No,No', '   ...y con el efectivo en el medio', foto(m)); }
{ const m = grande(); await di(m, 'hay todas menos bs, Colombia y efectivo'); chk(foto(m) === 'Si,Solo Envio,Solo Recibo,No,Si,No,Si,Si,Si,Si,Si,No,No,No,No,No', '   ...o de ultimo en una lista', foto(m)); }
for (const [t, no] of [['si hay todas las monedas menos bolívares, tampoco hay Colombia, tampoco hay Perú, o menos Argentina', 'Argentina,Colombia,Venezuela,Perú'], ['Si hay todas las monedas menos bolívares, tampoco Colombia ni Perú', 'Colombia,Venezuela,Perú'],
  ['si hay todas menos bs, no hay Colombia', 'Colombia,Venezuela'], ['si hay todas, tampoco hay Colombia, Perú y zelle', 'Colombia,Perú,Zelle'], ['si hay todas. No hay bs y tampoco usdt', 'Venezuela,USDT'], ['hay todas menos bs o Colombia', 'Colombia,Venezuela']]){
  const m = grande(), r = await di(m, t), v = m.hoja.slice(0, 11).filter(f => f[COL] === 'No').map(f => f.Pais).join();
  chk(v === no && foto(m).endsWith(EFE), '"' + t + '" -> apagadas: ' + no, [v, r.texto]); }
{ const m = grande(); await di(m, 'si hay todas menos bs, tampoco hay efectivo'); chk(foto(m) === 'Si,Solo Envio,Solo Recibo,Si,Si,No,Si,Si,Si,Si,Si,No,No,No,No,No', '"tampoco hay efectivo"', foto(m)); }
{ const m = grande(), otras = foto(m).split(','); await di(m, 'no hay zelle, tampoco Colombia'); otras[3] = otras[9] = 'No'; chk(foto(m) === otras.join(), 'sin "todas": apaga esas dos y ninguna otra', foto(m)); }
{ const m = grande(); await di(m, 'hay usdt, tampoco hay Colombia, Perú'); chk([en(m, 'USDT'), en(m, 'Colombia'), en(m, 'Perú')].join() === 'Si,No,No', 'lo que sigue a "tampoco" tambien es que no', foto(m)); }
{ const m = grande(), a = foto(m); await di(m, 'si hay todas menos bs, tampoco vino Pedro').catch(() => {}); chk(foto(m) === a, 'si algo no se entiende, no cambia nada', foto(m)); }
{ const m = grande(), a = foto(m); await di(m, 'no hay ninguna al mayor'); chk(foto(m) === a && lados(m, 'Colombia') === '-,no', '"no hay ninguna al mayor": la hoja no cambia', [foto(m), lados(m, 'Colombia')]); }
{ const m = grande(); await di(m, 'hay zelle hasta 500$'); await di(m, 'si hay todas', DIA + MIN); chk(JSON.parse(m.redis).m.ZELLE.max === 500, 'el limite que ya tenia una moneda sigue'); }
{ const m = grande(), a = foto(m); m.publicada = '<html>x</html>'; const r = await di(m, 'si hay todas'); chk(foto(m) === a && /no cambié nada/.test(r.texto), 'si Google falla: no toca nada y lo dice', r); }
for (const [t, esp] of [['si hay efectivo en Venezuela solo en detal', 'Si,Si,Si,Si,Si'], ['no hay efectivo Venezuela', 'No,No,No,No,No'], ['si hay efectivo Mérida', 'Si,Si,Si,Si,Si'], ['si hay efectivo en El Vigía', 'No,Si,Si,Si,Si'], ['no hay efectivo en Zulia y Punto Fijo', 'No,No,No,No,Si'], ['no hay efectivo El Tigre', 'No,No,Si,Si,No']]){
  const m = grande(), antes = foto(m).split(',').slice(0, 11).join(), r = await di(m, t), f = foto(m).split(',');
  chk(f.slice(11).join() === esp && f.slice(0, 11).join() === antes && /solo del detal/.test(r.texto) && !/Anotado/.test(r.texto), '"' + t + '"', [f.join(), r.texto]); }
{ const m = grande(), r = await di(m, 'Si hay todas las monedas y efectivo Venezuela solo al detal'); chk(!/No/.test(foto(m)) && lados(m, 'Venezuela') === 'si,si', 'todo junto: las monedas para los dos y el efectivo encendido', [foto(m), r.texto]); }
{ const m = grande(); await di(m, 'hay todas menos bs y efectivo'); chk(foto(m).endsWith('No,No,No,No,No') && en(m, 'Venezuela') === 'No' && en(m, 'USDT') === 'Si', '"todas menos bs y efectivo"', foto(m)); }
const mayorE = m => lib.efectivoMayorHoy(m.redis, DIA);
for (const [t, esp, may] of [['solo hay efectivo al detal', 'Si,Si,Si,Si,Si', false], ['solo hay efectivo al detal, al mayor no', 'Si,Si,Si,Si,Si', false], ['solo hay efectivo al detal al mayor no', 'Si,Si,Si,Si,Si', false], ['si hay efectivo al detal pero al mayor no hay', 'Si,Si,Si,Si,Si', false],
  ['hay efectivo al detal y no al mayor', 'Si,Si,Si,Si,Si', false], ['si hay efectivo al mayor', EFE, true], ['no hay efectivo al mayor', EFE, false], ['hay efectivo al detal y al mayor', 'Si,Si,Si,Si,Si', true], ['no hay efectivo Venezuela', 'No,No,No,No,No', false], ['hay efectivo Mérida al detal, al mayor no', 'Si,Si,Si,Si,Si', false]]){
  const m = grande(), antes = foto(m).split(',').slice(0, 11).join(); if (!may) await di(m, 'si hay efectivo al mayor');
  const r = await di(m, t); chk(foto(m) === antes + ',' + esp && mayorE(m) === may, '"' + t + '" -> mayor ' + (may ? 'sí' : 'no'), [foto(m), mayorE(m), r.texto]); }
{ const m = grande(); await di(m, 'si hay efectivo al mayor'); await di(m, 'no hay usdt'); chk(mayorE(m) && /efectivo Venezuela al \*mayor\*: \*sí hay\*/.test((await di(m, 'que monedas hay?')).texto), 'otra orden no lo borra, y "¿qué monedas hay?" lo dice'); }
{ const m = grande(), r = await di(m, 'Si hay todas las monedas, efectivo solo al detal al mayor no'); chk(!/No/.test(foto(m)) && !mayorE(m) && lados(m, 'Venezuela') === 'si,si', 'junto a "todas": el "al mayor no" es del efectivo', [foto(m), r.texto]); }
{ const m = grande(), a = foto(m), r = await di(m, 'si hay efectivo al mayor', Date.parse('2026-11-24T21:00:00-05:00')); chk(/cerrados/.test(r.texto) && foto(m) === a && !m.redis, 'de noche lo del mayor no se anota, y lo dice', r); }
{ const m = grande(), a = foto(m), r = await di(m, 'no hay efectivo Caracas'); chk(foto(m) === a && /no hay fila de efectivo en Caracas/.test(r.texto), 'una ciudad que no esta en la hoja: lo dice', r); }
{ const m = grande(), a = foto(m), r = await di(m, 'no hay efectivo'); chk(foto(m) === a && /¿El efectivo de Venezuela\?/.test(r.texto), '"no hay efectivo" a secas: pregunta', r); }
{ const m = grande(), a = foto(m), r = await di(m, 'no hay efectivo Venezuela', DIA, { sinLeer: true }); chk(foto(m) === a && /No pude cambiar la hoja/.test(r.texto) && JSON.stringify(r.escritos) === '[{}]', 'si no puede leer las filas: no escribe nada', r); }
{ const m = grande(), r = await di(m, 'no hay efectivo Venezuela', Date.parse('2026-11-24T21:00:00-05:00')); chk(foto(m).endsWith('No,No,No,No,No'), 'de noche tambien: es de la hoja', r); }
for (const t of ['no hay efectivo en caja', 'le di efectivo a Pedro', 'hay moneda para todos', 'no hay todas', 'todo listo', 'ya hay todo listo', 'hay todas las cuentas']){ const p = (await correr(wf, 'Entender Pedido', [{ texto: t, msgId: 'M', jid: ORD, ordenes: true }], {}, DIA))[0] || {}; chk(p.pedido !== 'moneda', '"' + t + '" no cambia nada', p); }

console.log('=== 6) El recordatorio de cada mañana ===');
{ const arma = async h => (await correr(rec, 'Armar Recordatorio', [{ data: csv(h) }], {}, DIA))[0];
  const r = await arma(hojaNueva());
  chk(/Apagados:\* Argentina, República Dominicana, cuba\n/.test(r.texto) && /Solo envío:\* Chile\n/.test(r.texto) && !/Colombia|Solo recibir:/.test(r.texto), 'dice los apagados y los de un solo lado', r);
  chk(!(await arma(hojaNueva().map(f => Object.assign(f, { [COL]: 'Si' })))), 'todo en Si: se calla');
  const toca = async f => (await new AsyncFunction('$execution', 'Date', nodo(rec, 'Toca Abrir?').parameters.jsCode)({ mode: 'trigger' }, reloj(Date.parse(f)))).length;
  chk(await toca('2026-11-24T09:05:00-05:00') === 1 && await toca('2026-11-24T09:35:00-05:00') === 0 && await toca('2026-12-25T09:05:00-05:00') === 0, 'solo al abrir, una vez, y un dia cerrado no');
  chk(!rec.nodes.some(n => /googleSheets|redis|supabase/i.test(n.type)) && rec.nodes.find(n => n.name === 'Avisar en Ordenes').parameters.jsonBody.includes(ORD), 'solo lee, y avisa en el grupo de ordenes'); }
console.log(fallos ? 'FALLARON ' + fallos : 'TODO OK'); process.exit(fallos ? 1 : 0);
