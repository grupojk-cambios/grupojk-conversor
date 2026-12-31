
const _strip = s => s ? String(s).replace(/^\d+[\w\.]*\s*/, '') : '';
const _findNode = (nodes, n) => (nodes || []).find(x => x.name === n || _strip(x.name) === _strip(n));
const _getConn = (conns, n) => {
  if (!conns) return null;
  const k = Object.keys(conns).find(x => x === n || _strip(x) === _strip(n));
  return k ? Reflect.get(conns, k) : null;
};
// Prueba del CABLEADO del Mayor (Fase 1): como el bot principal le pasa los grupos de clientes al
// workflow "Mayor: escuchar y registrar", y que NADA de eso pueda mandar un mensaje.
//
// Lo que se vigila:
//   - un grupo que esta en grupos_mayor va a la salida "mayor" (un solo nodo: Execute Sub-workflow)
//   - un grupo que NO esta en la tabla se ignora como siempre, y la entrega del comprobante del detal sigue igual
//   - la salida nueva es la ULTIMA del switch (los indices de las demas no cambian)
//   - ni el bot en ese camino ni el workflow del mayor tienen nodos que envien mensajes
//   - los chats privados de clientes del detal siguen igual
//
// Todos los datos de esta prueba son INVENTADOS: el repositorio es publico.
//
// Correr con:  node test_mayor_cableado.mjs

import { readFileSync } from 'fs';

const bot = JSON.parse(readFileSync('workflow_bot_whatsapp_v12.json', 'utf8').replace(/^﻿/, ''));
const mayor = JSON.parse(readFileSync('workflow_mayor.json', 'utf8').replace(/^﻿/, ''));
const nodo = (wf, n) => _findNode(wf.nodes, n);
const code = n => nodo(bot, n).parameters.jsCode;

let fallos = 0;
const chk = (ok, etiqueta, detalle) => {
  if (!ok) fallos++;
  console.log('  ' + (ok ? 'OK   ' : 'FALLO') + ' ' + etiqueta.padEnd(76) + ' ' + (detalle || ''));
};

const GRUPO_CLIENTE = '120363000000000001@g.us';
const GRUPO_OTRO = '120363000000000077@g.us';
const GRUPO_TRANSFERIR = '593961230380-1601657528@g.us';
const FILA_GRUPO = { grupo_jid: GRUPO_CLIENTE, nombre: 'Cliente Prueba PEDIDOS JK', tipo: 'cliente', cliente_whatsapp: '593990000001', activo: true };

// ---------- Arnes de "Solo Estos Numeros" ----------
function filtrar({ jid, fromMe = false, texto = 'hola', mensaje, grupos = [FILA_GRUPO], gruposCaido = false, soloEstos = [], tablas } = {}) {
  const data = { key: { remoteJid: jid, fromMe, id: 'ID1', participant: '123@lid', participantAlt: '593990000001@s.whatsapp.net' }, pushName: 'Alguien',
                 message: mensaje || { conversation: texto }, messageTimestamp: Math.floor(Date.now() / 1000) };
  const items = [{ json: { body: { data } } }];
  // Igual que en produccion: el filtro de clientes esta PRENDIDO (MODO_SOLO_CLIENTES = true) y hay un cliente del detal cargado.
  const t = Object.assign({ 'Clientes Detal Permitidos': [{ whatsapp: '593990000050', nombre: 'Cliente Detal' }], 'Perfiles Detal App': [],
                            'Redis Leer Pausa': [{}], 'Redis Leer Aviso': [{}] }, tablas || {});
  const $ = (n) => {
    if (n === 'Webhook Evolution API' || _strip(n) === 'Webhook Evolution API') return { all: () => items, first: () => items[0] };
    if (n === 'Grupos Mayor' || _strip(n) === 'Grupos Mayor') {
      if (gruposCaido === 'sin nodo') throw new Error('Node "Grupos Mayor" not executed');
      const filas = gruposCaido ? [{ error: { message: 'Supabase no responde' } }] : (grupos.length ? grupos : [{}]);
      return { all: () => filas.map(json => ({ json })), first: () => ({ json: filas[0] }) };
    }
    const v = t[n]; if (v === undefined) throw new Error('Node "' + n + '" not executed');
    const its = v.map(json => ({ json }));
    return { all: () => its, first: () => its[0] };
  };
  const js = code('Solo Estos Numeros')
    .replace(/const SOLO_ESTOS = .*;/, 'const SOLO_ESTOS = ' + JSON.stringify(soloEstos) + ';')
    .replace(/const MODO_SOLO_CLIENTES = .*;/, 'const MODO_SOLO_CLIENTES = true;');
  return new Function('$input', '$', js)({ all: () => [{ json: {} }] }, $).map(i => i.json);
}

console.log('=== 1) Un grupo de la tabla va a "mayor" ===');
{
  const r = filtrar({ jid: GRUPO_CLIENTE, texto: 'Pichincha Tlf 0990000001 clave 1234 100$' });
  chk(r.length === 1 && r[0].accionPausa === 'mayor', 'un mensaje del grupo del cliente: accionPausa = mayor', '-> ' + JSON.stringify(r.map(x => x.accionPausa)));
  chk(r[0].grupo.grupo_jid === GRUPO_CLIENTE && r[0].grupo.nombre === 'Cliente Prueba PEDIDOS JK', 'lleva la fila del grupo');
  chk(r[0].data.key.id === 'ID1' && r[0].data.key.participantAlt && r[0].data.message.conversation, 'y el mensaje de Evolution tal cual (id, quien, texto)');
  const k = filtrar({ jid: GRUPO_CLIENTE, fromMe: true, texto: 'ok' });
  chk(k.length === 1 && k[0].accionPausa === 'mayor', 'lo que escribe Kelvin en ese grupo tambien se registra (y NO pausa nada)', '-> ' + JSON.stringify(k.map(x => x.accionPausa)));
  chk(filtrar({ jid: GRUPO_CLIENTE, mensaje: { imageMessage: { caption: '' } } })[0].accionPausa === 'mayor', 'una foto del grupo tambien');
  chk(filtrar({ jid: GRUPO_CLIENTE, mensaje: { stickerMessage: {} } })[0].accionPausa === 'mayor', 'un sticker llega (el workflow lo descarta)');
  const inactivo = filtrar({ jid: GRUPO_CLIENTE, grupos: [Object.assign({}, FILA_GRUPO, { activo: false })] });
  chk(inactivo.length === 0, 'un grupo marcado inactivo se ignora', '-> ' + inactivo.length);
}

console.log('');
console.log('=== 2) Lo demas sigue igual ===');
{
  chk(filtrar({ jid: GRUPO_OTRO, texto: 'hola' }).length === 0, 'un grupo que NO esta en la tabla se ignora, como siempre');
  chk(filtrar({ jid: GRUPO_TRANSFERIR, texto: 'hola' }).length === 0, 'el grupo de transferir (detal) no se toca');
  chk(filtrar({ jid: GRUPO_OTRO, mensaje: { imageMessage: { caption: '' } }, texto: '' })[0].accionPausa === 'recordarFoto', 'la foto suelta en un grupo del detal: se recuerda, como antes');
  // aunque alguien cargue por error el grupo de transferir (detal) en grupos_mayor, NO se enruta al mayor
  const filaTransferir = { grupo_jid: GRUPO_TRANSFERIR, nombre: 'TRANSFERIR', tipo: 'destino', activo: true };
  const errorCargado = filtrar({ jid: GRUPO_TRANSFERIR, texto: 'hola', grupos: [filaTransferir] });
  chk(errorCargado.every(x => x.accionPausa !== 'mayor'), 'el grupo de TRANSFERIR del detal nunca va a mayor (aunque este en la tabla)', '-> ' + JSON.stringify(errorCargado.map(x => x.accionPausa)));
  const entregaIntacta = filtrar({ jid: GRUPO_TRANSFERIR, mensaje: { imageMessage: { caption: '', contextInfo: { stanzaId: 'PUB1' } } }, grupos: [filaTransferir] });
  chk(entregaIntacta.length === 1 && entregaIntacta[0].accionPausa === 'entregar', 'y la entrega del comprobante en ese grupo sigue funcionando', '-> ' + JSON.stringify(entregaIntacta.map(x => x.accionPausa)));
  const filaAvisos = { grupo_jid: '120363413942097019@g.us', nombre: 'AVISOS', tipo: 'destino', activo: true };
  chk(filtrar({ jid: '120363413942097019@g.us', texto: 'hola', grupos: [filaAvisos] }).every(x => x.accionPausa !== 'mayor'), 'el grupo de avisos (Notificaciones Clientes) tampoco');
  const destino = filtrar({ jid: GRUPO_OTRO, texto: 'Pichincha Tlf 0990000001 clave 1234 100$', grupos: [{ grupo_jid: GRUPO_OTRO, nombre: 'PICHINCHA', tipo: 'destino', activo: true }] });
  chk(destino.length === 1 && destino[0].accionPausa === 'mayor' && destino[0].grupo.tipo === 'destino', 'un grupo de destino de la tabla SI va a mayor', '-> ' + JSON.stringify(destino.map(x => x.accionPausa)));
  const grupoSinNodo = filtrar({ jid: GRUPO_OTRO, texto: 'hola', gruposCaido: 'sin nodo' });
  chk(grupoSinNodo.length === 0, 'si el nodo Grupos Mayor no corrio: no se rompe, se ignora el grupo');
  chk(filtrar({ jid: GRUPO_CLIENTE, gruposCaido: true }).length === 0, 'si Supabase no responde: el grupo se ignora (no se rompe)');
  chk(filtrar({ jid: GRUPO_CLIENTE, grupos: [] }).length === 0, 'tabla vacia: nada va a mayor');
  const privado = filtrar({ jid: '593990000050@s.whatsapp.net', texto: 'hola' });
  chk(privado.length === 1 && privado[0].accionPausa === 'seguir', 'un chat privado del detal sigue como siempre', '-> ' + JSON.stringify(privado.map(x => x.accionPausa)));
  const privFromMe = filtrar({ jid: '593990000050@s.whatsapp.net', fromMe: true, texto: 'hola' });
  chk(privFromMe.length === 1 && privFromMe[0].accionPausa === 'pausar', 'Kelvin escribiendole a un cliente privado: pausa, como siempre', '-> ' + JSON.stringify(privFromMe.map(x => x.accionPausa)));
  const falsaCoincidencia = filtrar({ jid: '593990000001@s.whatsapp.net', texto: 'hola' });
  chk(falsaCoincidencia.every(x => x.accionPausa !== 'mayor'), 'un privado (aunque sea el numero del cliente del grupo) nunca se toma por el grupo', '-> ' + JSON.stringify(falsaCoincidencia.map(x => x.accionPausa)));
}

console.log('');
console.log('=== 3) Router Pausa y el nodo que llama al workflow ===');
{
  const sw = nodo(bot, 'Router Pausa').parameters.rules.values.map(v => v.outputKey);
  // Despues de "mayor" se agrego "verificar" (23/11), tambien al final: las de antes no cambian de numero.
  // "registro" (15/12, clientes nuevos) tambien va al final. Y "aprender" (16/12, Kelvin le ensena al mayor) despues.
  // "cuentas" (16/12, avisos: pasar cuentas y tasas) va al final, SOLO cuando su workflow ya esta publicado ($CUENTAS_WORKFLOW_ID).
  const conCuentas = sw.length === 11;
  chk(sw.join() === 'seguir,pausar,reanudar,avisar,entregar,recordarFoto,mayor,verificar,registro,aprender' + (conCuentas ? ',cuentas' : ''),'la salida "mayor" sigue siendo la 7 (las nuevas van despues)', '-> ' + sw.join());
  const salidas = (bot.connections['Router Pausa'] || {}).main || [];
  chk(salidas.length === (conCuentas ? 11 : 10) && (!conCuentas || (salidas[10] || []).map(c => _strip(c.node)).join() === 'Avisos Cuentas y Tasas') && (salidas[8] || []).map(c => _strip(c.node)).join() === 'Registro Clientes Nuevos' && (salidas[9] || []).map(c => _strip(c.node)).join() === 'Mayor Aprender' && salidas[6].map(c => _strip(c.node)).join() === 'Mayor Escuchar', 'la salida 7 va solo a "Mayor Escuchar"', '-> ' + (salidas[6] || []).map(c => _strip(c.node)));
  chk(salidas.slice(0, 6).map(s => s.map(c => _strip(c.node)).join()).join('|') === 'Es mensaje de cliente?|Redis Guardar Pausa|Redis Borrar Pausa|Avisar Pausa|Ejecutar Operadoras|Ejecutar Operadoras',
      'las 6 salidas de antes siguen yendo donde iban (entregar y recordarFoto -> Ejecutar Operadoras)');
  const cond = nodo(bot, 'Router Pausa').parameters.rules.values[6].conditions.conditions[0];
  chk(cond.rightValue === 'mayor' && /accionPausa/.test(cond.leftValue), 'la regla compara accionPausa con "mayor"');
  const e = nodo(bot, 'Mayor Escuchar');
  chk(e.type === 'n8n-nodes-base.executeWorkflow' && e.typeVersion === 1.3, '"Mayor Escuchar" es un Execute Sub-workflow (1.3)');
  chk(e.parameters.workflowId && e.parameters.workflowId.value === 'HIERZLV4lwtuBRbZ', 'apunta al workflow "Mayor: escuchar y registrar"', '-> ' + (e.parameters.workflowId || {}).value);
  chk(e.parameters.options && e.parameters.options.waitForSubWorkflow === false, 'no espera al sub-workflow (el bot no se frena por el mayor)');
  chk(e.onError === 'continueRegularOutput', 'si el sub-workflow falla, el bot sigue');
  const sale = (n) => (((bot.connections[n] || {}).main || [])[0] || []).map(c => _strip(c.node)).join();
  chk(sale('Mayor Escuchar') === '', 'y no sigue a ningun otro nodo (despues de llamarlo, termina)');
  // (26/11) Perfiles Mayor App y Clientes Mayor Permitidos se quitaron: el mayor se atiende por sus grupos.
  chk(sale('Perfiles Detal App') === 'Grupos Mayor' && sale('Grupos Mayor') === 'Redis Leer Pausa', 'Grupos Mayor va entre Perfiles Detal App y Redis Leer Pausa');
  const g = nodo(bot, 'Grupos Mayor');
  chk(g.parameters.tableId === 'grupos_mayor' && g.parameters.operation === 'getAll' && g.parameters.returnAll === true, 'lee toda la tabla grupos_mayor');
  chk(g.executeOnce === true && g.onError === 'continueRegularOutput' && g.alwaysOutputData === true, 'una vez por evento, y si falla sigue');
  chk(g.credentials && g.credentials.supabaseApi && g.credentials.supabaseApi.name === 'Supabase Cambios JK', 'con la credencial de servicio (sin claves en el codigo)');
}

console.log('');
console.log('=== 4) QUIEN PUEDE MANDAR MENSAJES (Fase 2: solo 2 nodos, y a un destino que decide "Decidir Publicacion") ===');
{
  const ENVIA = /sendText|sendMedia|sendSticker|sendWhatsAppAudio|sendReaction|sendPoll|sendList|sendButtons|message\/send/i;
  const tipoEnvia = n => /evolutionApi|telegram|slack|whatsApp|gmail|emailSend|sendEmail/i.test(n.type) || (/httpRequest/.test(n.type) && ENVIA.test(JSON.stringify(n.parameters)));
  const enviaMayor = mayor.nodes.filter(tipoEnvia).map(n => n.name).sort();
  chk(JSON.stringify(enviaMayor) === JSON.stringify(['1.12 Avisar a Kelvin', '2.12 Marcar Capture al Cliente', '2.16 Avisar Saldo del Capture', 'Enviar', 'Enviar Resumen a Cobros', 'Enviar Saldo Disponible', 'Reaccionar al Cliente', 'Reenviar sin Cita']), 'solo ocho nodos mandan a WhatsApp: "2.12 Marcar Capture al Cliente" y "2.16 Avisar Saldo del Capture" (31/12), "1.12 Avisar a Kelvin" (31/12, solo al grupo de avisos), "Enviar", "Enviar Resumen a Cobros", "Enviar Saldo Disponible" (21/12), "Reenviar sin Cita" y "Reaccionar al Cliente"', '-> ' + enviaMayor);
  // el destino de cada mensaje sale SIEMPRE del item que armo "Decidir Publicacion" (nunca un id escrito a mano)
  const enviar = nodo(mayor, 'Enviar').parameters, reenviar = nodo(mayor, 'Reenviar sin Cita').parameters;
  chk(/\$json\.jid/.test(enviar.jsonBody) && !/@g\.us|@s\.whatsapp\.net/.test(JSON.stringify(enviar)), '"Enviar": el destino sale del item (json.jid), sin ids escritos a mano');
  chk(/Decidir Publicacion"\)\.item\.json\.jid/.test(reenviar.jsonBody) && !/@g\.us|@s\.whatsapp\.net/.test(JSON.stringify(reenviar)), '"Reenviar sin Cita": igual');
  const hacia = nombreNodo => { const r = []; for (const [de, c] of Object.entries(mayor.connections)) for (const sal of (c.main || [])) for (const x of sal) if (x.node === nombreNodo) r.push(de); return r.sort(); };
  chk(JSON.stringify(hacia('Enviar')) === JSON.stringify(['¿Es Solo Ensayo?']), '"Enviar" solo recibe de "¿Es Solo Ensayo?" (lo real)', '-> ' + hacia('Enviar'));
  // (Kelvin, 15/12) las vistas previas de ENSAYO no salen por WhatsApp, pero siguen las anotaciones (Redis, fila, vigilancia)
  {
    const si = nodo(mayor, '¿Es Solo Ensayo?'), se = nodo(mayor, 'Sin Enviar (Ensayo)');
    const cond = si && si.parameters.conditions.boolean[0].value1;
    chk(JSON.stringify(hacia('¿Es Solo Ensayo?')) === '["Decidir Publicacion"]' && /\$json\.etapa === "ensayo" && true/.test(cond), '"¿Es Solo Ensayo?": recibe de Decidir Publicacion y pregunta por la etapa ensayo', '-> ' + cond);
    const c = mayor.connections['¿Es Solo Ensayo?'].main;
    chk(c[0].map(x => x.node).join() === 'Sin Enviar (Ensayo)' && c[1].map(x => x.node).join() === 'Enviar', '   ...SI es ensayo -> "Sin Enviar (Ensayo)"; si NO -> "Enviar"', '-> ' + JSON.stringify(c));
    const s2 = (mayor.connections['Sin Enviar (Ensayo)'].main[0] || []).map(x => x.node).sort().join();
    const r2 = (mayor.connections['Reenviar sin Cita'].main[0] || []).map(x => x.node).sort().join();
    chk(s2 === r2 && s2 === 'Actualizar Fila,Armar Consolidado,Armar Mapa,Armar Vigilancia', '   ..."Sin Enviar (Ensayo)" sigue a los mismos nodos que un envio que salio (Redis, fila, vigilancia, consolidado)', '-> ' + s2);
    const out = new Function('$itemIndex', se.parameters.jsCode)(3);
    chk(se.parameters.mode === 'runOnceForEachItem' && out.json.key && /^ENSAYO-/.test(out.json.key.id) && !out.json.error, '   ...y devuelve un id de mentira (sin error) para que "Armar Mapa" anote el Redis', '-> ' + JSON.stringify(out));
    chk(!JSON.stringify(se.parameters).match(/http|evolution/i), '   ...sin mandar nada a WhatsApp');
  }
  chk(JSON.stringify(hacia('Reenviar sin Cita')) === JSON.stringify(['Fallo la Cita?']), '"Reenviar sin Cita" solo recibe del reintento', '-> ' + hacia('Reenviar sin Cita'));
  const codigos = mayor.nodes.filter(n => n.type.endsWith('.code')).map(n => n.parameters.jsCode).join(String.fromCharCode(10));
  chk(!/\$helpers|httpRequest|fetch\(|axios|XMLHttpRequest/.test(codigos), 'ningun nodo de codigo hace llamadas a internet');
  const tipos = [...new Set(mayor.nodes.map(n => n.type.replace('n8n-nodes-base.', '')))].sort();
  chk(tipos.every(t => ['stickyNote', 'executeWorkflowTrigger', 'code', 'redis', 'supabase', 'httpRequest', 'if', 'wait', '@n8n/n8n-nodes-langchain.openAi'].includes(t)), 'y no hay ningun otro tipo de nodo (nada de correo, Telegram...)', '-> ' + tipos.join());
  // La UNICA IA del mayor (27/11, pedido de Kelvin): "Leer Pago" solo LEE la foto que mando el cliente (como en el detal). No escribe a nadie.
  // (08/12) y "Transcribir Audio": Whisper pasa a texto la nota de voz. Tampoco escribe a nadie.
  const ias = mayor.nodes.filter(n => /openAi/i.test(n.type)).map(n => n.name + ':' + n.parameters.resource + '/' + n.parameters.operation).sort();
  chk(JSON.stringify(ias) === JSON.stringify(['Leer Pago:image/analyze', 'Transcribir Audio:audio/transcribe']),
      'las unicas IA son "Leer Pago" (lee la foto) y "Transcribir Audio" (oye la nota de voz); no escriben a nadie', '-> ' + ias.join(','));
  chk(JSON.stringify(((mayor.connections['¿Foto de Pago?'] || {}).main || [])[0].map(c => c.node)) === '["Descargar Foto"]', 'a la IA solo llegan las FOTOS del cliente ("¿Foto de Pago?")');
  // Desde "Mayor Escuchar" nada puede llegar a un nodo que envie
  const alcanzables = new Set(); const pila = ['Mayor Escuchar'];
  while (pila.length) { const x = pila.pop(); for (const s of ((bot.connections[x] || {}).main || [])) for (const c of s) if (!alcanzables.has(c.node)) { alcanzables.add(c.node); pila.push(c.node); } }
  chk(alcanzables.size === 0, 'desde "Mayor Escuchar" no se llega a ningun otro nodo del bot', '-> ' + [...alcanzables]);
  const codigoMayor = nodo(bot, 'Solo Estos Numeros').parameters.jsCode;
  chk(/accionPausa: 'mayor'/.test(codigoMayor) && !/enviar|sendText/.test(codigoMayor.slice(codigoMayor.indexOf("accionPausa: 'mayor'") - 200, codigoMayor.indexOf("accionPausa: 'mayor'") + 200)), 'la rama "mayor" de Solo Estos Numeros solo devuelve datos');
}

console.log('');
console.log('=== 5) El workflow del mayor ===');
{
  chk(mayor.name === 'Mayor: escuchar y registrar', 'se llama "Mayor: escuchar y registrar"');
  const t = nodo(mayor, 'Cuando lo Llama el Bot');
  chk(t.type === 'n8n-nodes-base.executeWorkflowTrigger' && t.parameters.inputSource === 'passthrough', 'empieza con Execute Workflow Trigger que acepta todos los datos');
  const g = nodo(mayor, 'Guardar en Supabase').parameters;
  chk(g.tableId === 'transacciones_mayor_por_whatsapp' && g.operation === 'create' && g.dataToSend === 'autoMapInputData', 'guarda en transacciones_mayor_por_whatsapp');
  for (const n of ['Redis Leer Visto', 'Guardar en Supabase', 'Redis Marcar Visto']) chk(!!nodo(mayor, n).credentials, n + ': con credencial (sin claves en el codigo)');
  for (const n of ['Redis Leer Visto', 'Guardar en Supabase', 'Redis Marcar Visto', 'Redis Leer Publicacion', 'Grupos Destino', 'Retiros Recientes', 'Enviar', 'Reenviar sin Cita', 'Actualizar Fila', 'Redis Guardar Publicacion'])
    chk(nodo(mayor, n).onError === 'continueRegularOutput', n + ': si falla, no se cae');
  // RST repetido (revision 25/11): los retiros recientes del MISMO grupo, una sola consulta aunque "Grupos Destino" traiga muchas filas
  const rr = nodo(mayor, 'Retiros Recientes');
  chk(rr.executeOnce === true && rr.alwaysOutputData === true && !!rr.credentials && rr.parameters.tableId === 'transacciones_mayor_por_whatsapp'
      && /grupo_jid=eq\./.test(rr.parameters.filterString) && /mensaje_id=neq\./.test(rr.parameters.filterString),
      '"Retiros Recientes": una sola consulta, del mismo grupo y sin el mensaje de ahora (y sigue aunque no haya filas)');
  const sale = n => (((mayor.connections[n] || {}).main || [])[0] || []).map(c => c.node);
  chk(JSON.stringify(sale('Grupos Destino')) === '["Retiros Recientes"]' && JSON.stringify(sale('Retiros Recientes')) === '["Redis Leer Borrado"]'
      // (08/12: los borrados) Redis Leer Borrado -> Fila Borrada -> Rastro en Bancos -> Revisar Borrado
      && JSON.stringify(sale('Redis Leer Borrado')) === '["Fila Borrada"]' && JSON.stringify(sale('Fila Borrada')) === '["Rastro en Bancos"]'
      && JSON.stringify(sale('Rastro en Bancos')) === '["Revisar Borrado"]' && JSON.stringify(sale('Revisar Borrado')) === '["Cobro de lo Publicado"]'
      // (12/12: el "NO COBRAR") Revisar Borrado -> Cobro de lo Publicado -> Redis Leer Sin Banco
      && JSON.stringify(sale('Cobro de lo Publicado')) === '["Redis Leer Sin Banco"]'
      && JSON.stringify(sale('Redis Leer Sin Banco')) === '["Leer Tasas"]' && JSON.stringify(sale('Leer Tasas')) === '["¿Pide la Cuenta?"]' && JSON.stringify(mayor.connections['¿Pide la Cuenta?'].main.map(r => r.map(c => c.node))) === '[["Leer Paises Activos"],["Redis Leer Monedas"]]' && JSON.stringify(sale('Leer Paises Activos')) === '["Redis Leer Monedas"]' && nodo(mayor, 'Leer Paises Activos').onError === 'continueRegularOutput' && nodo(mayor, 'Leer Paises Activos').alwaysOutputData === true && JSON.stringify(sale('Redis Leer Monedas')) === '["Redis Leer Turno Cuentas"]' && JSON.stringify(sale('Redis Leer Turno Cuentas')) === '["Pedidos de Moneda"]' && JSON.stringify(sale('Pedidos de Moneda')) === '["Formas de Pago Vistas"]'
      && JSON.stringify(sale('Formas de Pago Vistas')) === '["Saldo del Cliente"]' && JSON.stringify(sale('Saldo del Cliente')) === '["Corte del Cobrador"]'
      && JSON.stringify(sale('Corte del Cobrador')) === '["Filas de Cobros"]' && JSON.stringify(sale('Filas de Cobros')) === '["¿Foto de Pago?"]'
      && JSON.stringify(sale('Leer Pago')) === '["Decidir Publicacion"]',
      'el orden es Grupos Destino -> Retiros Recientes -> (borrados) -> Redis Leer Sin Banco -> Leer Tasas -> Formas de Pago Vistas -> Saldo del Cliente -> ¿Foto de Pago? -> Decidir Publicacion');
  // el saldo (Parte B): lee la vista saldo_mayor y anota en movimientos_mayor, sin caerse si la tabla no esta
  const sc = nodo(mayor, 'Saldo del Cliente'), gm = nodo(mayor, 'Guardar Movimientos');
  chk(sc.parameters.tableId === 'saldo_mayor' && sc.executeOnce === true && sc.onError === 'continueRegularOutput' && sc.alwaysOutputData === true
      && gm.parameters.tableId === 'movimientos_mayor' && gm.parameters.operation === 'create' && gm.onError === 'continueRegularOutput'
      && JSON.stringify(sale('Decidir Publicacion')) === '["¿Es Solo Ensayo?","Armar Movimientos","Armar Corte","Armar Entrega","Armar Anulacion","Armar No Cobrar","Armar Monto Vig"]' && JSON.stringify(sale('Armar Movimientos')) === '["Guardar Movimientos"]'
      && JSON.stringify(sale('Armar Anulacion')) === '["Anular Movimiento"]' && nodo(mayor, 'Anular Movimiento').parameters.tableId === 'movimientos_mayor' && nodo(mayor, 'Anular Movimiento').onError === 'continueRegularOutput',
      'el saldo: lee saldo_mayor y anota/anula en movimientos_mayor (Decidir Publicacion -> Armar Movimientos/Armar Anulacion)');
  // (12/12) "NO COBRAR": ve si ya cobraron la publicacion vieja y la pasa a 'verificar' en la vigilancia (filtro MANUAL, solo si seguia pendiente)
  const cp = nodo(mayor, 'Cobro de lo Publicado'), mn = nodo(mayor, 'Marcar No Cobrar');
  const condsMn = ((mn.parameters.filters || {}).conditions || []).map(c => c.keyName + '.' + c.condition + '.' + c.keyValue).join('&');
  chk(cp.parameters.tableId === 'vigilancia_rst_mayor' && cp.parameters.operation === 'getAll' && cp.executeOnce === true && cp.alwaysOutputData === true && cp.onError === 'continueRegularOutput' && !!cp.credentials
      && /id=eq\.-1/.test(cp.parameters.filterString)
      && JSON.stringify(sale('Armar No Cobrar')) === '["Marcar No Cobrar"]' && mn.parameters.tableId === 'vigilancia_rst_mayor' && mn.parameters.operation === 'update'
      && mn.parameters.filterType === 'manual' && /grupo_jid\.eq\./.test(condsMn) && /mensaje_id\.eq\./.test(condsMn) && /cobro\.eq\.pendiente/.test(condsMn)
      && mn.onError === 'continueRegularOutput' && !!mn.credentials,
      'NO COBRAR: "Cobro de lo Publicado" lee la vigilancia y "Marcar No Cobrar" pasa a verificar solo lo pendiente (filtro manual)', '-> ' + condsMn);
  // Redis Leer Publicacion: en el grupo del cliente, una edicion o un borrado leen donde quedo publicado (pubCli)
  chk(/pubCli:/.test(nodo(mayor, 'Redis Leer Publicacion').parameters.key) && /jepPend:/.test(nodo(mayor, 'Redis Leer Publicacion').parameters.key),
      '"Redis Leer Publicacion": en el grupo del cliente lee pubCli con una edicion/borrado y jepPend con lo demas');
  // Rastro en Bancos: la fecha va en ISO (con "+00:00" el + se volvia espacio en la URL y la consulta fallaba: caso Mario E 12/12)
  chk(/toISOString\(\)/.test(nodo(mayor, 'Rastro en Bancos').parameters.filterString) && /desde = new Date\(t0\)\.toISOString\(\)/.test(nodo(mayor, 'Rastro en Bancos').parameters.filterString),
      '"Rastro en Bancos": la fecha "desde" va en ISO (sin el + que se rompia en la URL)');
  // el corte del cobrador (27/11): lee corte_pendiente SOLO si el mensaje es un corte, y guarda el corte en cortes_cobradores
  const cc = nodo(mayor, 'Corte del Cobrador'), gc = nodo(mayor, 'Guardar Corte');
  const ge = nodo(mayor, 'Guardar Entrega');
  chk(cc.parameters.tableId === 'caja_consulta' && /motivo === "corte"/.test(cc.parameters.filterString) && /motivo === "recibido"/.test(cc.parameters.filterString) && /"nadie"/.test(cc.parameters.filterString)
      && cc.executeOnce === true && cc.onError === 'continueRegularOutput'
      && gc.parameters.tableId === 'cortes_cobradores' && gc.parameters.operation === 'create' && gc.onError === 'continueRegularOutput' && JSON.stringify(sale('Armar Corte')) === '["Guardar Corte"]'
      && ge.parameters.tableId === 'entregas_cobradores' && ge.parameters.operation === 'create' && ge.onError === 'continueRegularOutput' && JSON.stringify(sale('Armar Entrega')) === '["Guardar Entrega"]',
      'la caja: lee caja_consulta solo con un corte o un "recibido", guarda el corte (cortes_cobradores) y la entrega (entregas_cobradores)');
  // como pasa la operadora los pedidos del cliente (27/11): una sola consulta, de solo lectura, y si falla igual sigue
  const fp = nodo(mayor, 'Formas de Pago Vistas');
  chk(fp.parameters.operation === 'getAll' && fp.parameters.tableId === 'transacciones_mayor_por_whatsapp' && /datos->>cabecera=ilike/.test(fp.parameters.filterString)
      && fp.executeOnce === true && fp.onError === 'continueRegularOutput' && fp.alwaysOutputData === true && !!fp.credentials, '"Formas de Pago Vistas": una consulta de solo lectura (cabeceras del equipo), y si falla no se cae');
  // la hoja de tasas (27/11): solo LEE la hoja publicada (GET, sin credenciales), una vez, y si Google no contesta igual sigue
  const lt = nodo(mayor, 'Leer Tasas');
  chk(lt.parameters.method === 'GET' && /docs\.google\.com\/spreadsheets\/.*output=csv/.test(lt.parameters.url) && !lt.credentials && lt.executeOnce === true
      && lt.onError === 'continueRegularOutput' && lt.alwaysOutputData === true, '"Leer Tasas": solo lee la hoja publicada (GET, sin credenciales), una vez, y si falla no se cae');
  // "sin banco" (27/11): las veces que el cliente no puso el banco; UNA sola lectura, y si Redis falla igual sigue
  const lm = nodo(mayor, 'Redis Leer Monedas');
  chk(lm.parameters.operation === 'get' && lm.parameters.key === 'monedasJK' && lm.executeOnce === true && lm.alwaysOutputData === true && lm.onError === 'continueRegularOutput' && !!lm.credentials, '"Redis Leer Monedas": solo lee, una vez, y si falla no se cae');
  chk(/motivo === "cuenta_dia" \? "gid=908170655/.test(lt.parameters.url), '"Leer Tasas" baja la hoja de CUENTAS solo cuando piden la cuenta');
  const sb = nodo(mayor, 'Redis Leer Sin Banco');
  chk(sb.executeOnce === true && sb.alwaysOutputData === true && sb.onError === 'continueRegularOutput' && !!sb.credentials && sb.parameters.operation === 'get'
      && /sinBanco:/.test(sb.parameters.key), '"Redis Leer Sin Banco": una sola lectura (sinBanco:<grupo>), con credencial, y si falla no se cae');
  // (21/12) COBROS fila por fila: solo en su corte / cierre; con lo demas no trae nada
  const evalua = (expr, datos) => new Function('$', '$json', 'return ' + expr.replace(/^=\{\{/, '(').replace(/\}\}$/, ')'))(n2 => ({ first: () => ({ json: datos[n2] || {} }) }), {});
  const fc = nodo(mayor, 'Filas de Cobros');
  const cons = (motivo, nombre) => evalua(fc.parameters.filterString, { 'Hace Falta Publicar?': { motivo }, 'Cuando lo Llama el Bot': { grupo: { nombre } }, 'Decidir': { grupo_jid: 'G@g.us', fecha_mensaje: '2026-12-22T00:30:57.000Z' } });
  chk(fc.parameters.tableId === 'vigilancia_rst_mayor' && fc.parameters.operation === 'getAll' && fc.executeOnce === true && fc.alwaysOutputData === true && fc.onError === 'continueRegularOutput' && !!fc.credentials
      && cons('cierre_dia', '🪪COBROS💳') === 'grupo_jid=eq.G@g.us&cobro=eq.cobrado&cobro_en=gte.2026-12-21T05:00:00.000Z&cobro_en=lt.2026-12-22T05:00:00.000Z' && cons('corte', 'COBROS') === cons('cierre_dia', 'COBROS')
      && cons('corte', 'PICHINCHA') === 'id=eq.-1' && cons('cliente', 'COBROS') === 'id=eq.-1',
      '"Filas de Cobros": lo cobrado hoy (dia de Ecuador), solo en el corte / cierre de COBROS', '-> ' + cons('cierre_dia', 'COBROS'));
  // (21/12) la suma del cobrador espera a que se guarde el corte; los demas mensajes no esperan
  const ramas = n2 => ((mayor.connections[n2] || {}).main || []).map(r => (r || []).map(c => c.node).join());
  chk(JSON.stringify(sale('Hace Falta Publicar?')) === '["¿Es la Suma del Cobrador?"]' && ramas('¿Es la Suma del Cobrador?').join('|') === 'Esperar el Corte|Redis Leer Publicacion' && ramas('Esperar el Corte').join() === 'Redis Leer Publicacion'
      && /motivo === "suma_cobrador"/.test(JSON.stringify(nodo(mayor, '¿Es la Suma del Cobrador?').parameters).replace(/\\"/g, '"')) && nodo(mayor, 'Esperar el Corte').parameters.amount === 15 && nodo(mayor, 'Esperar el Corte').parameters.unit === 'seconds',
      'la suma del cobrador espera 15 s a que se guarde su corte; lo demas sigue de una');
  // (21/12) el ✅ que llega antes de que el mensaje este anotado: se reintenta una vez, sin pisar una marca mas nueva
  const mc = nodo(mayor, 'Marcar Cobro'), mr = nodo(mayor, 'Marcar Cobro (Reintento)');
  chk(mc.alwaysOutputData === true && JSON.stringify(sale('Marcar Cobro')) === '["¿Cobro Anotado?"]' && ramas('¿Cobro Anotado?').join('|') === '¿Avisar Cobro Cliente?,Entrega Anotada|Esperar para Reintentar'
      && ramas('Esperar para Reintentar').join() === 'Marcar Cobro (Reintento)' && ramas('Marcar Cobro (Reintento)').join() === '¿Avisar Cobro Cliente?,Entrega Anotada' && !mr.alwaysOutputData && mr.onError === 'continueRegularOutput' && !!mr.credentials
      && nodo(mayor, 'Esperar para Reintentar').parameters.amount === 20 && nodo(mayor, 'Esperar para Reintentar').parameters.unit === 'seconds',
      'el ✅ que llega antes que la fila: espera 20 s y lo intenta una vez mas');
  const marcaTs = Date.parse('2026-12-22T01:33:39.100Z');
  const fr = cobro => evalua(mr.parameters.filterString, { 'Entender Cobro': { grupo_jid: 'G@g.us', mensaje_id: 'M1', cobro, soloPendiente: cobro !== 'cobrado', marca_ts: marcaTs } });
  chk(fr('cobrado') === 'grupo_jid=eq.G@g.us&mensaje_id=eq.M1&or=(cobro_en.is.null,cobro_en.lt.2026-12-22T01:33:39.100Z,cobro_emoji.like.*⏱)' && /cobro=not\.in\.\(verificar,danado\)/.test(fr('no_cobrado')),
      '...el reintento no pisa una marca mas nueva ni un "verificar"', '-> ' + fr('no_cobrado'));
  // (21/12) el saldo disponible al anotar una entrega
  const cadS = ['Entrega Anotada', 'Contar Saldo', 'Cortes de Hoy', 'Cobrado de Hoy', 'Cierres de Hoy', 'Nombres de Grupos', 'Armar Saldo Disponible', 'Enviar Saldo Disponible'];
  const fS = n2 => evalua(nodo(mayor, n2).parameters.filterString, { 'Entrega Anotada': { desde: '2026-12-21T05:00:00.000Z' } });
  chk(cadS.every((n2, i) => i === cadS.length - 1 || ramas(n2).join() === cadS[i + 1]) && ramas('Anotar Vigilancia Manual').join() === 'Entrega Anotada'
      && cadS.slice(2, 6).every(n2 => { const q = nodo(mayor, n2); return q.parameters.operation === 'getAll' && q.executeOnce === true && q.alwaysOutputData === true && q.onError === 'continueRegularOutput' && !!q.credentials; })
      && fS('Cortes de Hoy') === 'hasta=gte.2026-12-21T05:00:00.000Z' && fS('Cobrado de Hoy') === 'cobro=eq.cobrado&cobro_en=gte.2026-12-21T05:00:00.000Z' && /^fecha_mensaje=gte\.2026-12-21T05:00:00\.000Z&or=\(/.test(fS('Cierres de Hoy'))
      && !!nodo(mayor, 'Enviar Saldo Disponible').credentials, 'el saldo disponible: con el ✅ (directo, reintento o escrito) lee los cortes de hoy y contesta');
  // el lienzo en orden de proceso (de izquierda a derecha)
  const x = n => nodo(mayor, n).position[0];
  const fila = ['Hace Falta Publicar?', 'Redis Leer Publicacion', 'Redis Leer Temporal', 'Grupos Destino', 'Retiros Recientes', 'Redis Leer Sin Banco', 'Leer Tasas', 'Formas de Pago Vistas', 'Saldo del Cliente', 'Corte del Cobrador', '¿Foto de Pago?', 'Descargar Foto', 'Foto a Binario', 'Leer Pago', 'Decidir Publicacion', 'Enviar', 'Fallo la Cita?'];
  chk(fila.every((n, i) => i === 0 || x(n) > x(fila[i - 1])), 'en el lienzo los nodos van en el orden del proceso, de izquierda a derecha');
  chk(!!nodo(mayor, 'Nota') && /FASE 2/.test(nodo(mayor, 'Nota').parameters.content) && /ENSAYO/.test(nodo(mayor, 'Nota').parameters.content), 'trae la nota que explica la Fase 2 y el modo ensayo');
}

console.log('');
console.log(fallos ? ('FALLARON ' + fallos) : 'TODO OK');
process.exit(fallos ? 1 : 0);

