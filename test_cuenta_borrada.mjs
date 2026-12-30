// 30/12 (pedido de Kelvin): el cliente BORRA la cuenta o manda otra a los pocos minutos (detal). Recorre los nodos reales de los workflows.
// Datos INVENTADOS. Correr con:  node test_cuenta_borrada.mjs
import { readFileSync } from 'fs';
const lee = f => JSON.parse(readFileSync(f, 'utf8').replace(/^\uFEFF/, ''));
const BOT = lee('workflow_bot_whatsapp_v12.json'), DEB = lee('workflow_debounce_admin.json'), IA = lee('workflow_ia_atencion.json');
const PUB = lee('workflow_operacion_publicar.json'), OP = lee('workflow_operadoras.json'), NOCHE = lee('workflow_liberar_noche.json');
const nodo = (w, n) => { const x = w.nodes.find(y => y.name === n); if (!x) throw new Error('no existe ' + n); return x; };
const cod = (w, n) => nodo(w, n).parameters.jsCode;
const ev = (expr, $, $json) => new Function('$', '$json', 'return (' + String(expr).replace(/^=\{\{/, '').replace(/\}\}$/, '') + ');')($, $json);
let f = 0; const chk = (c, t, d = '') => { if (!c) f++; console.log('  ' + (c ? 'OK   ' : 'FALLO') + ' ' + t + (c ? '' : ' -> ' + d)); };
const JID = '593990000001@s.whatsapp.net', DIA = Date.parse('2026-11-20T19:00:00Z'), NOCHE_T = Date.parse('2026-11-21T04:00:00Z');
const conHora = (t, fn) => { const real = Date.now; Date.now = () => t; try { return fn(); } finally { Date.now = real; } };
const FOTO = '[El cliente envio un COMPROBANTE de pago (imagen), datos leidos: Monto: $20.00, Moneda: USD, Banco: Chase, Referencia: 77770001 Huella: aaaa1111bbbb2222]';
const MALA = 'Pago movil\n0151\n04120000000\nV 11111111\nAna Prueba', BUENA = '01510000000000009999 Ana Prueba. V 11111111 ahorro 20$';

console.log('=== 1) el aviso de borrado que manda WhatsApp ===');
const llega = (event, data) => {
  const items = [{ json: { body: { event, data } } }];
  const $ = n => n === 'Webhook Evolution API' ? { all: () => items, first: () => items[0] } : { all: () => [{ json: {} }], first: () => ({ json: {} }) };
  return new Function('$input', '$', cod(BOT, 'Solo Estos Numeros'))({ all: () => [{ json: {} }] }, $).map(i => i.json);
};
const formas = [['messages.delete', { id: 'M2', remoteJid: JID, fromMe: false }], ['messages.delete', { key: { id: 'M2', remoteJid: JID, fromMe: false } }],
  ['messages.edited', { type: 0, key: { id: 'M2', remoteJid: JID, fromMe: false } }], ['messages.update', { status: 'DELETED', keyId: 'M2', remoteJid: JID, fromMe: false }]];
for (const [e, d] of formas) { const r = llega(e, d); chk(r.length === 1 && r[0].accionPausa === 'borrado' && r[0].idBorrado === 'M2' && r[0].jid === JID, e + ': se anota', JSON.stringify(r)); }
chk(!llega('messages.delete', { id: 'M2', remoteJid: JID, fromMe: true }).length, 'lo que borra Kelvin o el bot no cuenta');
chk(!llega('messages.delete', { id: 'M2', remoteJid: '1@g.us', fromMe: false }).length, 'en un grupo que no es del mayor, nada');
chk(!llega('messages.edited', { key: { id: 'M2', remoteJid: JID, fromMe: false }, type: 14, editedMessage: { conversation: 'hola' } }).length, 'editar no es borrar');
const salida = (w, router, llave) => { const i = nodo(w, router).parameters.rules.values.findIndex(v => v.outputKey === llave); return (w.connections[router].main[i] || []).map(x => x.node); };
chk(salida(BOT, 'Router Pausa', 'borrado')[0] === 'Ejecutar Operadoras' && salida(OP, 'Router Operadoras', 'borrado')[0] === 'Redis Anotar Borrado', 'los cables llegan a donde se anota');
chk(salida(OP, 'Router Operadoras', 'cuentaVentas')[0] === 'Redis Leer Cuenta Verificar' && salida(PUB, 'Router Publicacion', 'noche')[0] === 'Desempacar Filas Noche', 'las otras salidas siguen igual');

console.log('=== 2) lo borrado mientras se espera no se usa ===');
const combinar = (msgs, borrados) => {
  const d = { 'Redis Leer Mensajes': [{ mensajes: msgs.map(m => JSON.stringify(m)) }] };
  const $ = n => ({ first: () => ({ json: d[n][0] }), all: () => d[n].map(json => ({ json })) });
  d['Ids del Buffer'] = new Function('$', cod(DEB, 'Ids del Buffer'))($).map(i => i.json);
  d['Redis Leer Borrados'] = d['Ids del Buffer'].map(x => ({ borrado: borrados.includes(x.idRevisar) ? '1' : null }));
  return new Function('$', cod(DEB, 'Combinar'))($).map(i => i.json);
};
const m1 = { id: 'M1', texto: FOTO }, m2 = { id: 'M2', texto: MALA };
chk(combinar([m1, m2], [])[0].mensajes.length === 2, 'sin borrar nada, todo sigue igual');
const luz = combinar([m1, m2], ['M2'])[0];
chk(luz.mensajes.length === 1 && !luz.mensajeCombinado.includes('0412'), 'la cuenta borrada no pasa (la foto si)', JSON.stringify(luz));
chk(combinar([m2], ['M2']).length === 0, 'si borro todo, no se contesta nada');
chk(combinar([{ id: 'M1', texto: FOTO + '\n' + MALA }], ['M1'])[0].mensajeCombinado === FOTO, 'foto borrada con la cuenta escrita: queda la foto, no la cuenta');

const revisar = (mensajes, op, { ahora = DIA, filas = [], borrados = [], modo = 'detal' } = {}) => conHora(ahora, () => {
  const d = { 'Code in JavaScript': [{ cuentas: [{ Pais: 'Ecuador', Datos: '2200000001' }], modo, sessionId: 'x' }], 'Cuando lo Llama el Bot': [{ mensajes, jid: JID }],
    'Redis Leer Operacion': [{ operacion: op || null }], 'Consultar Operaciones WhatsApp': filas };
  const $ = n => { if (!(n in d)) throw new Error('nodo inesperado ' + n); return { first: () => ({ json: d[n][0] || {} }), all: () => d[n].map(json => ({ json })) }; };
  d['Ids por Revisar'] = new Function('$', cod(IA, 'Ids por Revisar'))($).map(i => i.json);
  d['Redis Leer Borrados'] = d['Ids por Revisar'].map(x => ({ borrado: borrados.includes(x.idRevisar) ? '1' : null }));
  const r = new Function('$', cod(IA, 'Revisar Operacion'))($)[0].json;
  d['Revisar Operacion'] = [r];
  const c = new Function('$', cod(IA, 'Preparar Correccion'))($);
  return Object.assign(r, { pub: c[0] ? c[0].json : null, op2: JSON.parse(r.operacionNueva) });
});
const paso1 = revisar(luz.mensajes);
chk(paso1.estadoOperacion === 'falta_cuenta' && !paso1.textoAprobar && /cuenta destino/.test(paso1.fraseNota), 'caso de la clienta: NO dice "Listo, recibido", pide la cuenta', paso1.estadoOperacion);
const paso2 = revisar([{ id: 'M3', texto: BUENA }], paso1.operacionNueva, { ahora: DIA + 5 * 60000 });
chk(paso2.estadoOperacion === 'completo' && paso2.registro.cuentas.length === 1 && paso2.registro.cuentas[0].id === 'M3', 'y al mandar la buena, pasa SOLO la buena', paso2.estadoOperacion + JSON.stringify(paso2.registro));
const g = revisar([m2]);
const g2 = revisar([m1], g.operacionNueva, { borrados: ['M2'] });
chk(g.estadoOperacion === 'falta_captura' && g2.estadoOperacion === 'falta_cuenta', 'cuenta guardada que despues borro: tampoco se usa', g2.estadoOperacion);
chk(nodo(IA, 'Consultar Operaciones WhatsApp').executeOnce === true, 'el historial se consulta una sola vez');

console.log('=== 3) la borra cuando ya paso al grupo ===');
const fila = (o = {}, c = {}) => ({ id: 50, creado: new Date(DIA).toISOString(), whatsapp: '593990000001', nombre_cliente: 'Ana Prueba', estado: 'en_proceso', id_msg_captura: 'M1', id_msgs_grupo: ['3EB0PUB', '3EB0FOTO'],
  cuentas: [{ id: 'M2', texto: MALA, monto: 20, ...c }], capturas: [], ...o });
const redis = {};
const borra = (idBorrado, filas1, filas2, { ahora = DIA + 60000, despues, pausa } = {}) => conHora(ahora, () => {
  const base = { accionPausa: 'borrado', idBorrado, jid: JID }, d = { 'Cuando lo Llama el Bot': [[base]] }, sale = [];
  const items = a => (a || []).map(json => ({ json }));
  const $ = n => { if (!(n in d)) throw new Error('nodo inesperado ' + n); return { first: () => ({ json: d[n][d[n].length - 1][0] }), all: (b, r) => { const v = d[n][r === undefined ? 0 : r]; if (!v) throw new Error('sin vuelta'); return items(v); } }; };
  const js = (n, entra, $runIndex = 0) => { const r = new Function('$', '$input', '$runIndex', cod(OP, n))($, { all: () => items(entra), first: () => items(entra)[0] }, $runIndex).map(i => i.json); (d[n] = d[n] || []).push(r); return r; };
  redis['borrado:' + idBorrado] = '1';
  let r = js('¿Era una Cuenta que ya Pasó?', filas1.length ? filas1 : [{}]), vueltas = 1;
  if (r.length && r[0].buscarOtraVez) { r = js('¿Era una Cuenta que ya Pasó?', (filas2 || []).length ? filas2 : [{}], 1); vueltas = 2; }
  if (!r.length) return { vueltas, sale };
  const p = js('Preparar Cuenta Borrada', r.map(x => ({ pubBorrada: redis['grupoMsg:' + x.publicacion] || null })));
  p.filter(x => ev(nodo(OP, '¿Ya Está en el Grupo?').parameters.conditions.conditions[0].leftValue, $, x)).forEach(x => sale.push(x.cuerpo));
  const notas = js('Datos Cuenta Borrada', p);
  d['Redis Leer Op Borrada'] = [[{ operacion: redis['op:' + p[0].jid] || null }]];
  const m = js('Marcar Op Borrada', d['Redis Leer Op Borrada'][0]);
  if (m.length) { redis['op:' + m[0].jid] = m[0].operacionNueva; d['Redis Releer Op Borrada'] = [[{ operacion: despues === undefined ? m[0].operacionNueva : despues }]]; d['Redis Leer Pausa Borrada'] = [[{ pausaBot: pausa || null }]]; js('¿Sigue sin la Buena?', [{}]).forEach(x => sale.push(x)); }
  return { vueltas, sale, notas, op: m.length ? m[0].operacionNueva : null };
});
redis['grupoMsg:3EB0PUB'] = JSON.stringify({ jid: JID, grupo: '' });
const b = borra('M2', [fila()]);
chk(b.sale.length === 2 && /593961230380-1601657528@g\.us/.test(b.sale[0].number) && /BORRÓ esta cuenta/.test(b.sale[0].text) && /no pagar todavía/.test(b.sale[0].text) && b.sale[0].quoted.key.id === '3EB0PUB', 'aviso en el grupo, citando la cuenta', JSON.stringify(b.sale));
chk(b.sale[1].number === JID && /pases de nuevo/.test(b.sale[1].text), 'a los 2 minutos se le pide al cliente');
chk(borra('M2', [fila()], [], { despues: '{}' }).sale.length === 1 && borra('M2', [fila()], [], { pausa: '1' }).sale.length === 1, 'si ya la mando, o Kelvin esta en el chat, no se le escribe');
redis['grupoMsg:3EB0PUB'] = JSON.stringify({ jid: JID, grupo: '777@g.us' });
chk(borra('M2', [fila()]).sale[0].number === '777@g.us', 'si la cuenta esta en el grupo de su pais, el aviso va alla');
redis['grupoMsg:3EB0PUB'] = JSON.stringify({ jid: JID, grupo: '' });
const justo = borra('M2', [], [fila()]);
chk(justo.vueltas === 2 && justo.sale.length === 2, 'la borro justo cuando estaba pasando: la encuentra al minuto', JSON.stringify(justo));
chk(!borra('M2', [], []).sale.length && !borra('M2', [fila({ estado: 'enviada' })], []).sale.length && !borra('M9', [fila()], [fila()]).sale.length, 'si ya se pago, o borro otra cosa, no pasa nada');
const dos = borra('M2', [fila(), fila({ id: 51, id_msgs_grupo: ['3EB0OTRA'] })]);
chk(dos.sale.length === 2 && dos.sale.every(x => /@g\.us/.test(x.number) && /Eran 2 cuentas/.test(x.text)) && !dos.op, 'un mensaje con 2 cuentas: se avisan las dos y lo revisa la operadora', JSON.stringify(dos.sale));
delete redis['op:' + JID];
const conMarca = borra('M2', [fila()]).op;
const cor = revisar([{ id: 'M3', texto: BUENA }], conMarca, { ahora: DIA + 5 * 60000, filas: [fila()] });
chk(cor.estadoOperacion === 'correccion' && cor.pub.modoPublicar === 'correccion' && cor.pub.fila === 50 && /DATOS CORREGIDOS por el cliente: paga a ESTA/.test(cor.pub.texto) && cor.pub.texto.includes('01510000000000009999') && !cor.op2.corregir && !cor.op2.cuenta, 'la buena sale como DATOS CORREGIDOS y no queda nada pendiente', cor.estadoOperacion + JSON.stringify(cor.pub));
chk(/Ya le pasé la cuenta corregida/.test(cor.fraseNota) && cor.fraseNota.indexOf('captura') === -1, 'y al cliente NO se le pide otra captura', cor.fraseNota);
chk(/MISMA cuenta/.test(revisar([m2], conMarca, { filas: [fila()] }).pub.texto), 'si manda la misma otra vez, se dice que si se puede pagar');
chk(/DATOS CORREGIDOS/.test(revisar([m1, { id: 'M3', texto: BUENA }], JSON.stringify({ ...JSON.parse(conMarca), hechos: [{ ref: '77770001', monto: 20, huella: 'aaaa1111bbbb2222', banco: 'Chase', destino: '', ts: DIA }] }), { filas: [fila()] }).pub?.texto || ''), 'aunque mande tambien la misma captura');
const tarde = revisar([{ id: 'M3', texto: BUENA }], conMarca, { filas: [fila({ estado: 'enviada' })] });
chk(tarde.estadoOperacion === 'correccion_tarde' && !tarde.pub && /asesor/.test(tarde.fraseNota), 'si mientras tanto ya se pago: NO se pasa otra cuenta, lo ve un asesor', tarde.estadoOperacion);
const otra = revisar([{ id: 'M4', texto: 'hola, ya la mandaron?' }], conMarca, { filas: [fila()] });
chk(otra.op2.corregir && /detenido/.test(otra.notaIA), 'si escribe otra cosa, la marca sigue y se le recuerda', otra.notaIA);

console.log('=== 4) manda otra cuenta sin borrar ===');
const nuevo = [{ id: 'M3', texto: BUENA }], T5 = { ahora: DIA + 5 * 60000, filas: [fila()] };
const p = revisar(nuevo, null, T5);
chk(p.estadoOperacion === 'confirmar_correccion' && !p.pub && /para corregir/.test(p.fraseNota), 'pregunta si es para corregir', p.estadoOperacion);
for (const t of ['si', 'Sí, por favor', 'es para corregir', 'la otra no era, me equivoqué', 'esa es la correcta']) { const r = revisar([{ id: 'M5', texto: t }], p.operacionNueva, T5); chk(r.estadoOperacion === 'correccion' && r.pub.fila === 50 && r.pub.idCuenta === 'M3' && !r.op2.cuenta, '"' + t + '": se corrige', r.estadoOperacion); }
for (const t of ['no', 'es para otro envío', 'No, es otra remesa']) { const r = revisar([{ id: 'M5', texto: t }], p.operacionNueva, T5); chk(r.estadoOperacion === 'falta_captura' && !r.pub && r.op2.cuenta && !r.op2.pregCorrige, '"' + t + '": es otro envio, falta la captura', r.estadoOperacion); }
const cap2 = revisar([{ id: 'M6', texto: FOTO.replace('77770001', '88880002').replace('aaaa1111', 'cccc3333') }], p.operacionNueva, T5);
chk(cap2.estadoOperacion === 'completo' && cap2.registro.cuentas[0].id === 'M3', 'si manda la captura, es otro envio y pasa normal', cap2.estadoOperacion);
const duda = revisar([{ id: 'M5', texto: 'a cuanto esta la tasa?' }], p.operacionNueva, T5);
chk(duda.op2.pregCorrige && duda.op2.cuenta && /para corregir/.test(duda.notaIA), 'si pregunta otra cosa, la pregunta sigue pendiente', duda.notaIA);
chk(revisar([{ id: 'M5', texto: 'si' }], p.operacionNueva, { ...T5, filas: [fila({ estado: 'enviada' })] }).estadoOperacion === 'correccion_tarde', 'dice que si, pero ya se pago: un asesor');
chk(revisar([{ id: 'M5', texto: 'si' }], p.operacionNueva, { ...T5, borrados: ['M3'] }).estadoOperacion === 'nada', 'si borro tambien la segunda, no se usa');
chk(revisar([{ id: 'M3', texto: 'Disculpa me equivoqué, es esta\n' + BUENA }], null, T5).estadoOperacion === 'correccion', '"me equivoqué" con la cuenta: se corrige sin preguntar');
chk(revisar(nuevo, null, { ...T5, ahora: DIA + 45 * 60000 }).estadoOperacion === 'falta_captura', 'a los 45 minutos es otro envio, como siempre');
chk(revisar(nuevo, null, { ...T5, filas: [fila({ estado: 'enviada' })] }).estadoOperacion === 'falta_captura', 'si el envio ya se pago, es otro envio');
chk(revisar(nuevo, null, { ...T5, modo: 'mayor' }).estadoOperacion === 'falta_captura', 'el mayor no cambia');
chk(revisar(nuevo, null, { ...T5, filas: [fila(), fila({ id: 51 })] }).estadoOperacion === 'falta_captura' && revisar(nuevo, null, { ...T5, filas: [fila(), fila({ id: 51 }, { monto: 35 })] }).op2.pregCorrige.fila === 50, 'con 2 cuentas en el envio: solo si el monto dice cual es');
borra('M2', [fila()]); redis['op:' + JID] = p.operacionNueva;
chk(borra('M2', [fila()], [], { ahora: DIA + 6 * 60000 }).sale.length === 1, 'manda la buena y DESPUES borra la mala: aviso al grupo, sin escribirle otra vez');

console.log('=== 5) de noche ===');
const esp = fila({ estado: 'en_espera', creado: new Date(NOCHE_T).toISOString(), id_msgs_grupo: [] });
delete redis['op:' + JID];
const bn = borra('M2', [esp], [], { ahora: NOCHE_T + 60000 });
chk(bn.sale.length === 1 && bn.sale[0].number === JID && /^CUENTA BORRADA/.test(bn.notas[0].notas) && bn.notas[0].filaId === 50, 'todavia no esta en el grupo: solo se anota y se le pide', JSON.stringify(bn));
const cn = revisar([{ id: 'M3', texto: BUENA }], bn.op, { ahora: NOCHE_T + 300000, filas: [esp] });
chk(cn.estadoOperacion === 'correccion' && cn.pub.modoPublicar === 'correccion_espera' && salida(PUB, 'Router Publicacion', 'correccion_espera')[0] === 'Datos Correccion Supabase', 'la buena solo cambia la fila', JSON.stringify(cn.pub));
const $pub = v => () => ({ first: () => ({ json: v }) });
const filtro = v => ev(nodo(PUB, 'Corregir Cuenta en Supabase').parameters.filterString, $pub(v), {});
chk(filtro({ fila: 50, publicacion: '' }) === 'id=eq.50&estado=in.(en_proceso,en_espera)' && filtro({ publicacion: 'X' }) === 'id_msgs_grupo=cs.["X"]&estado=in.(en_proceso,en_espera)', 'se cambia SU fila (y "verificar" sigue igual)', filtro({ fila: 50 }));
chk(!/^CUENTA BORRADA/.test(new Function('$', cod(PUB, 'Datos Correccion Supabase'))($pub(cn.pub))[0].json.notas), 'y se quita la nota de borrada');
const alAbrir = r => new Function('$', '$input', cod(NOCHE, 'Agrupar Operaciones'))(() => ({ all: () => [] }), { all: () => [{ json: r }] })[0].json.filas[0].cuenta;
chk(/^⚠️ El cliente BORRÓ/.test(alAbrir({ ...esp, notas: bn.notas[0].notas })) && /^Ana Prueba - \$20/.test(alAbrir(esp)), 'si nunca mando otra, al abrir sale con el aviso');

console.log(f ? '\n' + f + ' FALLO(S)' : '\nTODO OK'); process.exit(f ? 1 : 0);
