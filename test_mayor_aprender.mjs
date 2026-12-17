// Prueba de "KELVIN LE ENSENA AL BOT DEL MAYOR" (pedido de Kelvin, 16/12).
//
//   1) "Mayor: escuchar y registrar" (Armar Mapa) anota cada AVISO que sale al grupo de avisos: avisoMayor:<id>
//   2) el bot principal le pasa a "Mayor: aprender de avisos" SOLO lo que Kelvin escribe citando un aviso del mayor
//   3) "Mayor: aprender de avisos": que guarda, que aplica (forma de pago) y que le contesta a Kelvin
//
// Todos los datos de esta prueba son INVENTADOS: el repositorio es publico.
//
// Correr con:  node test_mayor_aprender.mjs

import { readFileSync } from 'fs';

const leer = f => JSON.parse(readFileSync(f, 'utf8').replace(/^﻿/, ''));
const wfApr = leer('workflow_mayor_aprender.json');
const wfBot = leer('workflow_bot_whatsapp_v12.json');
const wfMay = leer('workflow_mayor.json');
const nodo = (wf, n) => wf.nodes.find(x => x.name === n);

let fallos = 0;
const chk = (ok, etiqueta, detalle) => {
  if (!ok) fallos++;
  console.log('  ' + (ok ? 'OK   ' : 'FALLO') + ' ' + etiqueta.padEnd(72) + ' ' + (ok ? '' : (detalle || '')));
};

const AVISOS = '120363413942097019@g.us';
const GCLI = '120363000000000001@g.us';      // grupo de cliente inventado
const GPRO = '120363000000000002@g.us';      // grupo de proveedor inventado
const GBAN = '120363000000000003@g.us';      // grupo de banco inventado

// $() de mentira: cada nodo devuelve las filas que se le den
const hacer$ = tablas => n => {
  if (!(n in tablas)) throw new Error('Node "' + n + '" not executed');
  const its = tablas[n].map(json => ({ json }));
  return { all: () => its, first: () => its[0], itemMatching: i => its[i] };
};

console.log('=== 1) El mayor anota cada aviso que manda (avisoMayor:<id>) ===');
{
  const code = nodo(wfMay, 'Armar Mapa').parameters.jsCode;
  const correr = (envios, respuestas, grupo) => {
    const $ = hacer$({ 'Decidir Publicacion': envios, 'Cuando lo Llama el Bot': [{ grupo }] });
    return new Function('$input', '$', code)({ all: () => respuestas.map(json => ({ json })) }, $).map(i => i.json);
  };
  const g = { grupo_jid: GCLI, nombre: 'Cliente Prueba PEDIDOS', tipo: 'cliente', proveedor: false };
  const out = correr(
    [ { etapa: 'aviso', jid: AVISOS, texto: '⚠️ PAGO SIN ENTENDER — Cliente Prueba (10:00): no pude leer la foto.', fila_id: 77 },
      { etapa: 'banco', jid: GBAN, texto: 'CLIENTE PRUEBA\nPICHINCHA\nMonto: 100$' },
      { etapa: 'ensayo', jid: AVISOS, texto: '🧪 ENSAYO — vista' } ],
    [ { key: { id: 'AVISO1' } }, { key: { id: 'BANCO1' } }, { key: { id: 'ENSAYO-1-2' }, sin_enviar: true } ], g);
  const av = out.find(o => o.clave === 'avisoMayor:AVISO1');
  chk(!!av && av.ttl === 7 * 24 * 3600, 'un aviso al grupo de avisos -> avisoMayor:<id> por 7 dias');
  const v = av ? JSON.parse(av.valor) : {};
  chk(v.grupo_jid === GCLI && v.grupo_tipo === 'cliente' && v.proveedor === false && v.fila_id === 77 && v.etapa === 'aviso' && /PAGO SIN ENTENDER/.test(v.texto),
      '   ...con el grupo, la fila y el texto del aviso', JSON.stringify(v));
  chk(!out.some(o => o.clave === 'avisoMayor:BANCO1'), '   ...una publicacion en un banco NO es un aviso');
  chk(!out.some(o => /^avisoMayor:ENSAYO/.test(o.clave)), '   ...una vista de ensayo (no salio) no se anota');
  const fallo = correr([{ etapa: 'aviso', jid: AVISOS, texto: 'x' }], [{ error: { message: 'Connection Closed' } }], g);
  chk(!fallo.some(o => /^avisoMayor:/.test(o.clave)), '   ...un aviso que no salio (error) no se anota');
}

console.log('');
console.log('=== 2) El bot principal: a quien le pasa a "Mayor: aprender de avisos" ===');
{
  // el bot se arma con el interruptor apagado mientras no exista el workflow: aqui se prende para probar el bloque
  const code = nodo(wfBot, 'Solo Estos Numeros').parameters.jsCode;
  const codeOn = code.replace('const APRENDER_AVISOS = false;', 'const APRENDER_AVISOS = true;');
  const codeOff = code.replace('const APRENDER_AVISOS = true;', 'const APRENDER_AVISOS = false;');
  const permitidos = Array.from({ length: 12 }, (_, i) => '5939900005' + String(10 + i));
  function filtrar({ jid = AVISOS, fromMe = true, id = 'KELVIN01', message = { extendedTextMessage: { text: 'este cliente paga con RST', contextInfo: { stanzaId: 'AVISO1' } } },
                     avisoMayor = '{"grupo_jid":"' + GCLI + '"}', regAviso = '', encendido = true, grupos = [], contextInfo = null } = {}) {
    const data = { key: { remoteJid: jid, fromMe, id }, pushName: 'Kelvin', messageTimestamp: Math.floor(Date.now() / 1000), message };
    if (contextInfo) data.contextInfo = contextInfo;      // asi lo manda Evolution de verdad: la cita afuera del mensaje
    const items = [{ json: { body: { data } } }];
    const tablas = {
      'Clientes Detal Permitidos': permitidos.map(w => ({ whatsapp: w })), 'Perfiles Detal App': [],
      'Redis Leer Pausa': [{}], 'Redis Leer Aviso': [{}], 'Grupos Mayor': grupos,
      'Redis Leer Registro': [{}], 'Redis Leer Registro Aviso': [regAviso ? { registroAviso: regAviso } : {}],
      'Redis Leer Aviso Mayor': [avisoMayor ? { avisoMayor } : {}]
    };
    const t$ = hacer$(tablas);
    const $ = n => n === 'Webhook Evolution API' ? { all: () => items, first: () => items[0] } : t$(n);
    return new Function('$input', '$', encendido ? codeOn : codeOff)({ all: () => [{ json: {} }] }, $).map(i => i.json);
  }
  const ap = filtrar();
  chk(ap.length === 1 && ap[0].accionPausa === 'aprender', 'Kelvin cita un aviso del mayor -> "aprender"', JSON.stringify(ap));
  chk(ap[0] && ap[0].stanzaId === 'AVISO1' && ap[0].texto === 'este cliente paga con RST' && ap[0].msgId === 'KELVIN01' && ap[0].jid === AVISOS && /grupo_jid/.test(ap[0].aviso),
      '   ...con el aviso citado, lo que escribio y el id de su mensaje', JSON.stringify(ap[0]));
  const opera = filtrar({ fromMe: false, id: 'OPER01' });
  chk(!opera.some(x => x.accionPausa === 'aprender'), 'la operadora (no Kelvin) -> no le ensena al bot');
  const bot = filtrar({ id: '3EB0ABCDEF' });
  chk(!bot.some(x => x.accionPausa === 'aprender'), 'un mensaje que mando el propio bot -> nada');
  const otra = filtrar({ avisoMayor: '' });
  chk(!otra.some(x => x.accionPausa === 'aprender'), 'citando algo que NO es un aviso del mayor -> como antes');
  const sinCita = filtrar({ message: { conversation: 'paga con rst' } });
  chk(!sinCita.some(x => x.accionPausa === 'aprender'), 'sin citar nada -> como antes');
  const otroGrupo = filtrar({ jid: GCLI });
  chk(!otroGrupo.some(x => x.accionPausa === 'aprender'), 'en otro grupo -> nada');
  const reg = filtrar({ regAviso: '{"jid":"x"}', message: { extendedTextMessage: { text: 'si', contextInfo: { stanzaId: 'AVISO1' } } } });
  chk(reg.length === 1 && reg[0].accionPausa === 'registro', 'un aviso de cliente nuevo sigue yendo al registro (no se cruza)', JSON.stringify(reg));
  const apagado = filtrar({ encendido: false });
  chk(!apagado.some(x => x.accionPausa === 'aprender'), 'con el interruptor apagado (sin id) -> nada, como antes');
  // por AUDIO (17/12): la nota de voz de Kelvin citando el aviso
  const notaVoz = (stanzaId, enData) => enData
    ? { audioMessage: { seconds: 12 } }
    : { audioMessage: { seconds: 12, contextInfo: stanzaId ? { stanzaId } : undefined } };
  const au = filtrar({ message: notaVoz('AVISO1') });
  chk(au.length === 1 && au[0].accionPausa === 'aprender' && au[0].audio === true && au[0].texto === '' && au[0].msgId === 'KELVIN01' && au[0].stanzaId === 'AVISO1',
      'Kelvin cita el aviso con un AUDIO -> "aprender" con audio=true', JSON.stringify(au));
  chk(!filtrar({ message: notaVoz('AVISO1'), fromMe: false, id: 'OPER02' }).some(x => x.accionPausa === 'aprender'), '   ...un audio de la operadora -> nada');
  chk(!filtrar({ message: notaVoz('') }).some(x => x.accionPausa === 'aprender'), '   ...un audio sin citar nada -> nada');
  chk(filtrar()[0].audio === false, '   ...lo escrito sigue con audio=false');
  // los mensajes del VIGILANTE DE ABONOS (no salen del mayor: no tienen llave en Redis, se reconocen por el encabezado)
  const GRUPOS = [ { grupo_jid: GCLI, nombre: 'Cliente Prueba PEDIDOS', tipo: 'cliente', proveedor: false, activo: true },
                   { grupo_jid: GPRO, nombre: 'Otro Cliente PEDIDOS', tipo: 'cliente', proveedor: false, activo: true },
                   { grupo_jid: GBAN, nombre: 'PICHINCHA', tipo: 'destino', activo: true } ];
  const vig = (cuerpo, extra) => filtrar(Object.assign({ avisoMayor: '', grupos: GRUPOS, message: { audioMessage: { seconds: 5,
    contextInfo: { stanzaId: '3EB0VIG01', quotedMessage: { conversation: '🛡️ VIGILANTE DE ABONOS (18:30)\n\n' + cuerpo } } } } }, extra || {}));
  const v1 = vig('⚠️ Foto de PAGO de 10 USD (Banco Pichincha) que NO se anotó en su saldo — Cliente Prueba PEDIDOS, 18:16 (ejecución 1)');
  const av1 = v1[0] && v1[0].aviso ? JSON.parse(v1[0].aviso) : {};
  chk(v1.length === 1 && v1[0].accionPausa === 'aprender' && v1[0].audio === true && av1.etapa === 'vigilante' && av1.grupo_jid === GCLI && av1.grupo_tipo === 'cliente' && /Foto de PAGO/.test(av1.texto),
      'Kelvin responde (audio) al VIGILANTE -> "aprender", con el cliente que nombra', JSON.stringify(v1));
  const v2 = vig('⚠️ algo — Cliente Prueba PEDIDOS, 18:16\n\n⚠️ otra cosa — Otro Cliente PEDIDOS, 18:20');
  chk(v2[0] && v2[0].accionPausa === 'aprender' && JSON.parse(v2[0].aviso).grupo_jid === '', '   ...si nombra 2 clientes -> sin grupo (no se aplica forma de pago a ciegas)');
  chk(!vig('x — Cliente Prueba PEDIDOS', { fromMe: false, id: 'OPER03' }).some(x => x.accionPausa === 'aprender'), '   ...la operadora respondiendo al vigilante -> nada');
  const noVig = filtrar({ avisoMayor: '', grupos: GRUPOS, message: { extendedTextMessage: { text: 'forzar' } }, contextInfo: { stanzaId: '3EB0DET01', quotedMessage: { conversation: '⚠️ Este comprobante NO cuadra' } } });
  const vData = filtrar({ avisoMayor: '', grupos: GRUPOS, message: { audioMessage: { seconds: 5 } }, contextInfo: { stanzaId: '3EB0VIG02', quotedMessage: { conversation: '🛡️ VIGILANTE DE ABONOS (18:30)\n\n⚠️ x — Otro Cliente PEDIDOS, 18:16' } } });
  chk(vData[0] && vData[0].accionPausa === 'aprender' && JSON.parse(vData[0].aviso).grupo_jid === GPRO, '   ...tambien con la cita afuera del mensaje (como la manda Evolution)', JSON.stringify(vData));
  chk(!noVig.some(x => x.accionPausa === 'aprender') && noVig[0] && noVig[0].accionPausa === 'entregar', '   ..."forzar" citando un aviso del DETAL sigue yendo a la entrega (no se cruza)', JSON.stringify(noVig));
  // TODO lo demas (16/12, Kelvin: "agregalo todo"): cualquier respuesta de Kelvin a un mensaje del BOT (id 3EB0) en avisos
  const citaBot = (texto, quoted, extra) => filtrar(Object.assign({ avisoMayor: '', grupos: GRUPOS,
    message: texto === null ? { audioMessage: { seconds: 18 } } : { extendedTextMessage: { text: texto } },
    contextInfo: { stanzaId: '3EB0BOT01', quotedMessage: { conversation: quoted } } }, extra || {}));
  const g1 = citaBot(null, '🧪 ENSAYO (registro de clientes nuevos)\n\nA Cliente Inventado le escribiría ahora: ...');
  chk(g1.length === 1 && g1[0].accionPausa === 'aprender' && g1[0].audio === true && JSON.parse(g1[0].aviso).etapa === 'registro' && /ENSAYO \(registro/.test(JSON.parse(g1[0].aviso).texto),
      'audio de Kelvin citando una vista de ENSAYO del registro -> "aprender" (origen registro)', JSON.stringify(g1));
  const g2 = citaBot('ese cliente siempre pide por la noche, no le cobres recargo', '*Cliente necesita atencion*\n\nNumero: +000');
  chk(g2[0] && g2[0].accionPausa === 'aprender' && JSON.parse(g2[0].aviso).etapa === 'general', 'texto citando un aviso del DETAL -> "aprender" (origen general)', JSON.stringify(g2));
  chk(citaBot('.', 'aviso del detal')[0].accionPausa === 'aprender', '"." en avisos -> "aprender" (Kelvin: solo "forzar" entrega)');
  chk(citaBot('hay que verificar si ese pago llego', 'aviso del detal')[0].accionPausa === 'aprender', '"verificar..." en avisos -> "aprender" (ahi no hay publicaciones de cuentas)');
  chk(citaBot('forzar', '⚠️ Este comprobante NO cuadra')[0].accionPausa === 'entregar', '"forzar" en avisos -> sigue siendo la ENTREGA');
  const g3 = filtrar({ avisoMayor: '', message: { extendedTextMessage: { text: 'esto lo dijo la operadora, ojo' } }, contextInfo: { stanzaId: 'A5OPERADORA1', quotedMessage: { conversation: 'mensaje de una operadora' } } });
  chk(!g3.some(x => x.accionPausa === 'aprender'), 'citando un mensaje que NO es del bot (de una operadora) -> nada');
  chk(!citaBot('comentario', 'aviso', { fromMe: false, id: 'OPER09' }).some(x => x.accionPausa === 'aprender'), 'una operadora citando un mensaje del bot -> nada');
  const g4 = citaBot('.', 'publicacion', { jid: '120363000000000009@g.us' });
  chk(g4[0] && g4[0].accionPausa === 'entregar', 'en OTRO grupo (operaciones) "." citando al bot -> sigue siendo la entrega', JSON.stringify(g4));
  // el registro: solo el "si" / "no"; un comentario o un audio citando el aviso de un cliente nuevo -> aprender
  const reg2 = citaBot('ese no es cliente, es un proveedor', '👤 CLIENTE NUEVO: Cliente Inventado', { regAviso: '{"jid":"x"}' });
  chk(reg2[0] && reg2[0].accionPausa === 'aprender' && JSON.parse(reg2[0].aviso).etapa === 'registro', 'comentario citando un aviso de cliente nuevo -> "aprender" (antes se perdia)', JSON.stringify(reg2));
  chk(citaBot(null, '👤 CLIENTE NUEVO', { regAviso: '{"jid":"x"}' })[0].accionPausa === 'aprender', '   ...un audio tambien -> "aprender"');
  chk(citaBot('No', '👤 CLIENTE NUEVO', { regAviso: '{"jid":"x"}' })[0].accionPausa === 'registro', '   ..."No" -> sigue yendo al registro');
  chk(citaBot('Sí, agrégalo', '👤 CLIENTE NUEVO', { regAviso: '{"jid":"x"}' })[0].accionPausa === 'registro', '   ..."Sí, agrégalo" -> sigue yendo al registro');
  // la llave de Redis del aviso citado tambien sale de un audio
  const llave = nodo(wfBot, 'Redis Leer Aviso Mayor');
  if (llave) {
    const expr = llave.parameters.key.replace(/^=\{\{\s*/, '').replace(/\s*\}\}$/, '');
    const evalLlave = data => new Function('$', 'return ' + expr)(n => ({ first: () => ({ json: { body: { data } } }) }));
    chk(evalLlave({ message: notaVoz('AVISO7') }) === 'avisoMayor:AVISO7', 'Redis Leer Aviso Mayor: la llave sale del audio citado', evalLlave({ message: notaVoz('AVISO7') }));
    chk(evalLlave({ message: { extendedTextMessage: { text: 'x', contextInfo: { stanzaId: 'AVISO8' } } } }) === 'avisoMayor:AVISO8', '   ...y del texto citado, como antes');
    chk(evalLlave({ message: { conversation: 'x' } }) === 'avisoMayor:nada', '   ...sin cita -> una llave que no existe');
  }
  // cableado (solo cuando ya esta prendido en el bot)
  if (nodo(wfBot, 'Mayor Aprender')) {
    const c = wfBot.connections;
    const sal = n => ((c[n] || {}).main || []).map(s => (s || []).map(x => x.node).join('+'));
    chk(sal('Redis Leer Aviso')[0] === 'Redis Leer Aviso Mayor', 'cableado: Redis Leer Aviso -> Redis Leer Aviso Mayor', sal('Redis Leer Aviso'));
    chk(sal('Router Pausa')[9] === 'Mayor Aprender', 'cableado: salida 9 del Router Pausa -> Mayor Aprender', JSON.stringify(sal('Router Pausa')));
    const reglas = nodo(wfBot, 'Router Pausa').parameters.rules.values;
    chk(reglas[9] && reglas[9].conditions.conditions[0].rightValue === 'aprender', '   ...y la regla 9 es "aprender"');
    chk(nodo(wfBot, 'Mayor Aprender').parameters.options.waitForSubWorkflow === false, '   ...sin esperar (el bot no se frena)');
  } else console.log('  (el bot todavia no tiene el nodo "Mayor Aprender": falta el id del workflow)');
}

console.log('');
console.log('=== 3) "Mayor: aprender de avisos" ===');
{
  const code = n => nodo(wfApr, n).parameters.jsCode;
  const avisoCli = { grupo_jid: GCLI, grupo_nombre: 'Cliente Prueba PEDIDOS', grupo_tipo: 'cliente', proveedor: false, fila_id: 77, etapa: 'aviso', texto: '⚠️ PAGO SIN ENTENDER — Cliente Prueba' };
  const preparar = (texto, aviso = avisoCli) =>
    new Function('$input', '$', code('Preparar Pregunta'))({ first: () => ({ json: { texto, aviso: JSON.stringify(aviso), stanzaId: 'AVISO1', msgId: 'KELVIN01', jid: AVISOS } }) }, () => { throw new Error('no'); }).map(i => i.json);
  const decidir = (p, ia) => {
    const resp = ia === null ? { error: { message: 'timeout' } } : { choices: [{ message: { content: typeof ia === 'string' ? ia : JSON.stringify(ia) } }] };
    return new Function('$input', '$', code('Decidir Aprendizaje'))({ first: () => ({ json: resp }) }, hacer$({ 'Preparar Pregunta': [p] })).map(i => i.json);
  };
  const p = preparar('este cliente paga con RST')[0];
  chk(p && p.instruccion === 'este cliente paga con RST' && p.esCliente === true && p.cuerpo.model === 'gpt-4o-mini' && p.cuerpo.response_format.type === 'json_object',
      'Preparar: arma la pregunta para la IA (gpt-4o-mini, respuesta en JSON)');
  chk(/PAGO SIN ENTENDER/.test(p.cuerpo.messages[1].content) && /paga con RST/.test(p.cuerpo.messages[1].content), '   ...con el aviso citado y lo que dijo Kelvin');
  chk(preparar('   ').length === 0, 'Preparar: un mensaje vacio -> nada');

  const d1 = decidir(p, { tipo: 'forma_pago', forma_pago: 'rst', resumen: 'Cliente Prueba paga con RST' })[0];
  chk(d1.forma === 'rst' && d1.fila.tipo === 'forma_pago' && d1.fila.estado === 'aplicado' && d1.grupo_jid === GCLI, 'forma de pago RST en un cliente -> se APLICA', JSON.stringify(d1));
  chk(/^📝 Aprendido: Cliente Prueba PEDIDOS paga con RST/.test(d1.respuesta) && d1.msgId === 'KELVIN01' && d1.jid === AVISOS, '   ...y le contesta "📝 Aprendido: ... paga con RST"', d1.respuesta);
  chk(d1.fila.instruccion === 'este cliente paga con RST' && d1.fila.aviso_id === 'AVISO1' && d1.fila.mensaje_id === 'KELVIN01' && d1.fila.fila_id === 77 && d1.fila.grupo_nombre === 'Cliente Prueba PEDIDOS',
      '   ...la fila guarda lo que dijo, el aviso y el cliente');
  const d2 = decidir(p, { tipo: 'forma_pago', forma_pago: 'CUENTA', resumen: 'paga por cuenta' })[0];
  chk(d2.forma === 'cuenta' && /paga con CUENTA/.test(d2.respuesta), 'forma de pago "CUENTA" (en mayusculas) -> cuenta');
  const pPro = preparar('este paga con rst', Object.assign({}, avisoCli, { grupo_jid: GPRO, proveedor: true }))[0];
  const d3 = decidir(pPro, { tipo: 'forma_pago', forma_pago: 'rst', resumen: 'x' })[0];
  chk(d3.forma === null && d3.fila.tipo === 'nota' && d3.fila.estado === 'pendiente', 'forma de pago en un PROVEEDOR -> no se aplica, queda como nota', JSON.stringify(d3.fila));
  const pBan = preparar('paga con rst', Object.assign({}, avisoCli, { grupo_jid: GBAN, grupo_tipo: 'destino' }))[0];
  chk(decidir(pBan, { tipo: 'forma_pago', forma_pago: 'rst', resumen: 'x' })[0].forma === null, 'forma de pago citando un aviso de un BANCO -> no se aplica');
  chk(decidir(p, { tipo: 'forma_pago', forma_pago: 'efectivo', resumen: 'x' })[0].fila.tipo === 'nota', 'forma de pago rara (efectivo) -> nota');
  const d4 = decidir(p, { tipo: 'correccion', forma_pago: null, resumen: 'La foto era un pago de 200$' })[0];
  chk(d4.fila.tipo === 'correccion' && d4.fila.estado === 'pendiente' && d4.forma === null && /^📝 Anotado para la revisión \(corrección\): La foto era un pago de 200\$/.test(d4.respuesta),
      'correccion -> pendiente para la revision', d4.respuesta);
  const d5 = decidir(p, { tipo: 'arreglo', forma_pago: null, resumen: 'Que no tome las publicidades como pago' })[0];
  chk(d5.fila.tipo === 'arreglo' && /\(arreglo\)/.test(d5.respuesta), 'arreglo -> pendiente, "(arreglo)"');
  const dNada = decidir(p, { tipo: 'nada', forma_pago: null, resumen: '' });
  chk(dNada.length === 1 && dNada[0].tipo === 'nada' && dNada[0].reaccion === '✅' && !dNada[0].fila && !dNada[0].respuesta && dNada[0].msgId === 'KELVIN01',
      '"ok", "gracias" -> no se guarda ni se contesta: solo ✅ en su mensaje', JSON.stringify(dNada));
  const d6 = decidir(p, null)[0];
  chk(d6.fila.tipo === 'sin_clasificar' && d6.fila.estado === 'pendiente' && /no lo entendí bien/.test(d6.respuesta), 'la IA fallo -> igual se anota (sin_clasificar)', JSON.stringify(d6));
  chk(decidir(p, 'esto no es json')[0].fila.tipo === 'sin_clasificar', 'la IA contesto algo que no es JSON -> sin_clasificar');
  chk(decidir(p, { tipo: 'inventado', resumen: 'x' })[0].fila.tipo === 'sin_clasificar', 'un tipo que no existe -> sin_clasificar');

  // la fila para Supabase: solo las columnas de la tabla
  const fila = new Function('$input', code('Fila para Supabase'))({ first: () => ({ json: d1 }) })[0].json;
  const sql = readFileSync('sql/mayor_aprendizajes.sql', 'utf8');
  const columnas = Object.keys(fila);
  chk(columnas.every(c => new RegExp('\\n  ' + c + '\\s').test(sql)), 'Fila para Supabase: todas sus columnas existen en sql/mayor_aprendizajes.sql', columnas.filter(c => !new RegExp('\\n  ' + c + '\\s').test(sql)).join(','));
  chk(['forma_pago', 'correccion', 'arreglo', 'nota', 'sin_clasificar'].every(t => sql.includes("'" + t + "'")), '   ...y la tabla acepta todos los tipos');

  // la respuesta: avisa si algo no se pudo guardar
  const resp = (d, guardado, forma) => new Function('$', code('Armar Respuesta'))(hacer$(Object.assign({ 'Decidir Aprendizaje': [d], 'Guardar Aprendizaje': [guardado] }, forma ? { 'Guardar Forma de Pago': [forma] } : {})))[0].json.texto;
  chk(resp(d1, { id: 5 }, { forma_pago: 'rst' }) === d1.respuesta, 'Armar Respuesta: todo bien -> la respuesta tal cual');
  chk(/^⚠️ No pude guardar que Cliente Prueba PEDIDOS paga con RST/.test(resp(d1, { id: 5 }, { error: 'x' })), 'Armar Respuesta: no se guardo la forma de pago -> lo dice');
  chk(/^⚠️ No pude guardar/.test(resp(d1, { id: 5 }, {})), '   ...ni encontro el grupo -> lo dice');
  chk(/No lo pude anotar en Supabase/.test(resp(d4, { error: { message: 'relation does not exist' } })), 'Armar Respuesta: falta la tabla -> lo dice (¿se corrio el SQL?)');
  // la reaccion, como la del vigilante: ✅ lo entendio y lo guardo / ❌ no
  const reac = (d, guardado, forma) => new Function('$', code('Armar Respuesta'))(hacer$(Object.assign({ 'Decidir Aprendizaje': [d], 'Guardar Aprendizaje': [guardado] }, forma ? { 'Guardar Forma de Pago': [forma] } : {})))[0].json;
  const r1 = reac(d1, { id: 5 }, { forma_pago: 'rst' });
  chk(r1.reaccion === '✅' && r1.msgId === 'KELVIN01' && r1.jid === AVISOS, 'Reaccion: forma de pago guardada -> ✅ en el mensaje de Kelvin');
  chk(reac(d4, { id: 6 }).reaccion === '✅', '   ...correccion guardada -> ✅');
  chk(reac(d1, { id: 5 }, { error: 'x' }).reaccion === '❌', '   ...no se pudo guardar la forma de pago -> ❌');
  chk(reac(d4, { error: { message: 'x' } }).reaccion === '❌', '   ...no se pudo anotar en Supabase -> ❌');
  chk(reac(d6, { id: 7 }).reaccion === '❌', '   ...la IA no lo entendio (sin_clasificar) -> ❌');

  // cableado
  const c = wfApr.connections;
  const sal = n => ((c[n] || {}).main || []).map(s => (s || []).map(x => x.node).join('+'));
  chk(JSON.stringify(sal('Es Forma de Pago?')) === '["Guardar Forma de Pago","Armar Respuesta"]' && sal('Guardar Forma de Pago')[0] === 'Armar Respuesta', 'cableado: forma de pago -> grupos_mayor -> respuesta');
  chk(sal('Responder en Avisos')[0] === 'Fallo la Cita?' && sal('Fallo la Cita?')[0] === 'Responder sin Cita', 'cableado: si la cita falla, se responde sin cita');
  chk(sal('Decidir Aprendizaje')[0] === '¿Es Solo Ok?' && JSON.stringify(sal('¿Es Solo Ok?')) === '["Reaccionar","Fila para Supabase"]' && sal('Armar Respuesta')[0] === 'Responder en Avisos+Reaccionar',
      'cableado: "ok" -> solo Reaccionar; lo demas -> guardar, responder y Reaccionar', JSON.stringify([sal('¿Es Solo Ok?'), sal('Armar Respuesta')]));
  const rn = nodo(wfApr, 'Reaccionar');
  chk(/sendReaction/.test(rn.parameters.url) && /reaction: \$json\.reaccion/.test(rn.parameters.jsonBody) && /id: \$json\.msgId/.test(rn.parameters.jsonBody) && rn.onError === 'continueRegularOutput',
      'Reaccionar: sendReaction al mensaje de Kelvin (y sigue aunque falle)');
  const gf = nodo(wfApr, 'Guardar Forma de Pago').parameters;
  chk(gf.tableId === 'grupos_mayor' && gf.filterType === 'manual' && gf.filters.conditions.length === 1 && gf.filters.conditions[0].keyName === 'grupo_jid', 'Guardar Forma de Pago: solo ese grupo (filtro manual por grupo_jid)');
  chk(nodo(wfApr, 'Guardar Aprendizaje').parameters.tableId === 'aprendizajes_mayor' && nodo(wfApr, 'Guardar Aprendizaje').onError === 'continueRegularOutput', 'Guardar Aprendizaje: en aprendizajes_mayor y sigue aunque falle');
  chk(!JSON.stringify(wfApr).match(/sk-[A-Za-z0-9]{20,}|apikey"\s*:\s*"[A-Za-z0-9]{20,}/), 'sin llaves escritas en el workflow (solo credenciales de n8n)');

  // ---- por AUDIO (17/12) ----
  const entradaAudio = { texto: '', audio: true, aviso: JSON.stringify(avisoCli), stanzaId: 'AVISO1', msgId: 'KELVIN09', jid: AVISOS };
  const ponerTexto = transcripcion => new Function('$input', '$', '$json', code('Poner Texto del Audio'))(
    null, hacer$({ 'Cuando lo Llama el Bot': [entradaAudio] }), transcripcion).map(i => i.json);
  const t1 = ponerTexto({ text: '  este cliente paga con RST  ' })[0];
  chk(t1.texto === 'este cliente paga con RST' && t1.audio === true && t1.audioFallido === false && t1.msgId === 'KELVIN09' && t1.stanzaId === 'AVISO1' && /grupo_jid/.test(t1.aviso),
      'Poner Texto del Audio: la transcripcion pasa a ser el texto (con el aviso y el id del audio)', JSON.stringify(t1));
  chk(ponerTexto({ error: { message: 'no binary' } })[0].audioFallido === true, '   ...si Whisper fallo -> audioFallido');
  const a2b = new Function('$json', code('Audio a Binario'));
  chk(a2b({ base64: 'T2dnUw==' })[0].binary.data.mimeType === 'audio/ogg' && a2b({})[0].json.sinAudio === true, 'Audio a Binario: base64 -> archivo ogg; sin base64 -> sinAudio');
  const prepAudio = x => new Function('$input', '$', code('Preparar Pregunta'))({ first: () => ({ json: x }) }, () => { throw new Error('no'); }).map(i => i.json);
  const pa = prepAudio(t1)[0];
  chk(pa.audio === true && pa.audioFallido === false && /por AUDIO/.test(pa.cuerpo.messages[1].content), 'Preparar: le avisa a la IA que es una transcripcion de audio');
  const pf = prepAudio(Object.assign({}, entradaAudio, { audioFallido: true }))[0];
  chk(pf && pf.audioFallido === true && /audio que no se pudo entender/.test(pf.instruccion), 'Preparar: un audio que no se entendio igual sigue (para contestarle)');
  const da = decidir(pa, { tipo: 'forma_pago', forma_pago: 'rst', resumen: 'Cliente Prueba paga con RST' })[0];
  chk(/^🎤 Entendí: "este cliente paga con RST"\n📝 Aprendido: Cliente Prueba PEDIDOS paga con RST/.test(da.respuesta) && da.forma === 'rst',
      'audio + forma de pago -> se aplica y contesta "🎤 Entendí: ..." + "📝 Aprendido"', da.respuesta);
  chk(da.fila.instruccion === '🎤 este cliente paga con RST', '   ...y en Supabase queda marcado como audio (🎤)');
  chk(decidir(pa, { tipo: 'nada', resumen: '' })[0].reaccion === '✅', 'audio que solo dice "ok" -> solo ✅');
  const dfa = decidir(pf, { tipo: 'forma_pago', forma_pago: 'rst', resumen: 'x' })[0];
  chk(reac(dfa, { id: 9 }).reaccion === '❌', '   ...y ❌ en su audio');
  chk(dfa.forma === null && dfa.fila.tipo === 'sin_clasificar' && dfa.respuesta === '🎤 No pude entender tu audio. Escríbemelo, porfa.',
      'audio que no se entendio -> NO aplica nada y le pide que lo escriba', JSON.stringify(dfa));
  chk(JSON.stringify(sal('Cuando lo Llama el Bot')) === '["¿Es Audio?"]' && JSON.stringify(sal('¿Es Audio?')) === '["Descargar Audio","Preparar Pregunta"]'
      && sal('Descargar Audio')[0] === 'Audio a Binario' && sal('Audio a Binario')[0] === 'Transcribir Audio' && sal('Transcribir Audio')[0] === 'Poner Texto del Audio'
      && sal('Poner Texto del Audio')[0] === 'Preparar Pregunta', 'cableado: ¿Es Audio? -> bajar -> binario -> Whisper -> texto -> Preparar (y lo escrito va directo)');
  const des = nodo(wfApr, 'Descargar Audio');
  chk(/getBase64FromMediaMessage/.test(des.parameters.url) && /Cuando lo Llama el Bot'\)\.first\(\)\.json\.msgId/.test(des.parameters.jsonBody) && des.onError === 'continueRegularOutput',
      'Descargar Audio: baja el audio de Kelvin por su id (y sigue aunque falle)');
  const tr = nodo(wfApr, 'Transcribir Audio');
  chk(tr.parameters.operation === 'transcribe' && tr.parameters.options.language === 'es' && tr.onError === 'continueRegularOutput', 'Transcribir Audio: Whisper en espanol (y sigue aunque falle)');
}

console.log('');
console.log(fallos ? ('FALLARON ' + fallos) : 'TODO OK');
process.exit(fallos ? 1 : 0);
