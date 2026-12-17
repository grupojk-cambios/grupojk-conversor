// Prueba del REGISTRO DE CLIENTES NUEVOS (pedido de Kelvin, 15/12).
//
//   - el bot le pasa al workflow de registro SOLO los numeros que no estan en la lista y pueden ser nuevos
//     (no grupos, no los del mayor, no los ya revisados, no si la lista vino casi vacia)
//   - solo es "nuevo" si el chat no tenia mensajes de antes (a un amigo o proveedor no se le dice nada)
//   - lee el telefono de quien lo recomendo (tambien de un contacto compartido) y ve si es cliente
//   - con foto + telefono avisa a Kelvin; a los 15 min recuerda UNA vez lo que falta (si Kelvin no le escribio)
//   - Kelvin cita el aviso con "si" (agregar) o "no"; en ENSAYO no se le escribe al cliente ni se toca Supabase
//
// Todos los datos de esta prueba son INVENTADOS: el repositorio es publico.
//
// Correr con:  node test_registro_nuevos.mjs

import { readFileSync } from 'fs';

const leer = f => JSON.parse(readFileSync(f, 'utf8').replace(/^﻿/, ''));
const wfReg = leer('workflow_registro_nuevos.json');
const wfBot = leer('workflow_bot_whatsapp_v12.json');
const codeReg = n => wfReg.nodes.find(x => x.name === n).parameters.jsCode;
const codeBot = n => wfBot.nodes.find(x => x.name === n).parameters.jsCode;

let fallos = 0;
const chk = (ok, etiqueta, detalle) => {
  if (!ok) fallos++;
  console.log('  ' + (ok ? 'OK   ' : 'FALLO') + ' ' + etiqueta.padEnd(64) + ' ' + (detalle || ''));
};

const NUEVO   = '111222333444555@lid';            // LID inventado
const NUEVO_T = '593990000111@s.whatsapp.net';     // su telefono inventado
const RECOM   = '593990000222';                     // cliente que lo recomienda (inventado)
const GRUPO   = '120363413942097019@g.us';

// ---------- Arnes de un nodo del workflow de registro ----------
// nodos: { 'Nombre del nodo': [json, json...] }  ->  $('Nombre').first()/all()
function correr(nombre, ent, nodos = {}, { real = false } = {}) {
  let code = codeReg(nombre);
  if (real) code = code.replace("const MODO = 'ensayo';", "const MODO = 'real';");
  const tabla = Object.assign({ 'Cuando lo Llama el Bot': [ent] }, nodos);
  const $ = n => {
    if (!(n in tabla)) throw new Error('Node "' + n + '" not executed');
    const its = tabla[n].map(json => ({ json }));
    return { all: () => its, first: () => its[0] };
  };
  return new Function('$', '$input', code)($, { all: () => [] });
}
const entMsg = (extra = {}) => Object.assign({ modo: 'mensaje', jid: NUEVO, alt: NUEVO_T, msgId: 'MSG1', ts: Math.floor(Date.now() / 1000), tipo: 'texto', texto: '', vcards: [], pushName: 'Cliente Prueba' }, extra);

console.log('=== 1) Decidir Paso ===');
{
  chk(correr('Decidir Paso', entMsg(), { 'Redis Leer Estado': [{}] })[0].json.paso === 'historia', 'primera vez -> revisar el historial');
  chk(correr('Decidir Paso', entMsg(), { 'Redis Leer Estado': [{ estado: JSON.stringify({ inicio: 1 }) }] })[0].json.paso === 'procesar', 'ya registrandose -> procesar');
  chk(correr('Decidir Paso', entMsg(), { 'Redis Leer Estado': [{ estado: JSON.stringify({ no: true }) }] }).length === 0, 'no es nuevo -> nada');
  chk(correr('Decidir Paso', entMsg(), { 'Redis Leer Estado': [{ estado: JSON.stringify({ hecho: true }) }] }).length === 0, 'ya aprobado -> nada');
  chk(correr('Decidir Paso', entMsg({ jid: '' }), { 'Redis Leer Estado': [{}] }).length === 0, 'sin jid -> nada');
}

console.log('');
console.log('=== 2) ¿Es nuevo? (el historial del chat en Evolution) ===');
{
  const ahora = Math.floor(Date.now() / 1000);
  const hist = recs => [{ messages: { total: recs.length, records: recs.map(t => ({ messageTimestamp: t })) } }];
  const r1 = correr('Es Nuevo?', entMsg({ ts: ahora }), { 'Buscar Historial': hist([ahora]), 'Buscar Historial Telefono': hist([ahora - 30]) });
  chk(r1[0].json.nuevo === true, 'solo mensajes de ahora -> ES nuevo');
  chk(JSON.parse(r1[0].json.guardar).inicio > 0, '  y se guarda cuando empezo');
  const r2 = correr('Es Nuevo?', entMsg({ ts: ahora }), { 'Buscar Historial': hist([ahora]), 'Buscar Historial Telefono': hist([ahora - 86400 * 40]) });
  chk(r2[0].json.nuevo === false, 'un mensaje de hace 40 dias (en el chat del telefono) -> NO');
  chk(JSON.parse(r2[0].json.guardar).no === true, '  y queda marcado para no revisarlo otra vez');
  const r3 = correr('Es Nuevo?', entMsg({ ts: ahora }), { 'Buscar Historial': [{ error: 'timeout' }], 'Buscar Historial Telefono': hist([]) });
  chk(r3[0].json.nuevo === false, 'Evolution no contesto -> NO (mejor callar)');
  const r4 = correr('Es Nuevo?', entMsg({ ts: ahora }), { 'Buscar Historial': [{ messages: { total: 300, records: [{ messageTimestamp: ahora }] } }], 'Buscar Historial Telefono': hist([]) });
  chk(r4[0].json.nuevo === false, 'chat con muchos mensajes -> NO');
  // (Kelvin, 16/12) empresas y notificaciones automaticas: no son clientes
  const vacio = { 'Buscar Historial': hist([ahora]), 'Buscar Historial Telefono': hist([ahora]) };
  const atm = correr('Es Nuevo?', entMsg({ ts: ahora, tipo: 'imagen', pushName: 'o', texto: '*Evite el cobro coactivo*  Hola, CLIENTE.  La agencia le informa que registra obligaciones pendientes' }), vacio);
  chk(atm[0].json.nuevo === false && /empresa/.test(JSON.parse(atm[0].json.guardar).motivo), 'un aviso de deuda de una agencia -> NO es cliente (empresa)');
  const bg = correr('Es Nuevo?', entMsg({ ts: ahora, pushName: 'Banco Ejemplo', texto: 'Buenas tardes, tenemos un compromiso para hoy del pago de su prestamo' }), vacio);
  chk(bg[0].json.nuevo === false, 'un banco cobrando una cuota -> NO es cliente');
  chk(correr('Es Nuevo?', entMsg({ ts: ahora, pushName: 'Cooperativa JEP', texto: 'Hola' }), vacio)[0].json.nuevo === false, 'una cooperativa por el nombre -> NO');
  chk(correr('Es Nuevo?', entMsg({ ts: ahora, pushName: '.', texto: 'Hola, tienes cambio a Colombia?' }), vacio)[0].json.nuevo === true, 'pero "Hola, ¿tienes cambio a Colombia?" SÍ es un cliente nuevo');
  chk(correr('Es Nuevo?', entMsg({ ts: ahora, pushName: 'Cambios Ejemplo', texto: 'Necesito recibir pesos por Chile' }), vacio)[0].json.nuevo === true, '...y un negocio que pide un cambio también (no es una notificación)');
  chk(correr('Es Nuevo?', entMsg({ ts: ahora, pushName: 'Sabrina', texto: 'buenas, a cómo está el sol?' }), vacio)[0].json.nuevo === true, '...ni un nombre que contiene "sa" o "atm" dentro de otra palabra');
  // (Kelvin, 16/12) guardado en los CONTACTOS del telefono (Evolution lo conoce desde que se conecto, 19/11) = conocido
  const conContacto = fecha => Object.assign({}, vacio, { 'Buscar Contacto': [{ remoteJid: NUEVO_T, createdAt: fecha, isSaved: true }] });
  const gc = correr('Es Nuevo?', entMsg({ ts: ahora, pushName: 'Cliente Prueba', texto: 'Necesito recibir pesos por Chile' }), conContacto('2026-11-19T22:19:58.602Z'));
  chk(gc[0].json.nuevo === false && /contactos/.test(JSON.parse(gc[0].json.guardar).motivo), 'un contacto guardado (Evolution lo conoce desde el 19/11) -> NO es nuevo');
  chk(correr('Es Nuevo?', entMsg({ ts: ahora, texto: 'Hola' }), conContacto(new Date(Date.now() - 2 * 86400000).toISOString()))[0].json.nuevo === false, 'un contacto que guardaste hace 2 dias (despues de conectar Evolution) -> NO es nuevo');
  chk(correr('Es Nuevo?', entMsg({ ts: ahora, texto: 'Hola, quiero cambiar' }), conContacto(new Date().toISOString()))[0].json.nuevo === true, 'un contacto que Evolution vio por primera vez HOY -> SÍ es nuevo');
  chk(correr('Es Nuevo?', entMsg({ ts: ahora, texto: 'Hola' }), Object.assign({}, vacio, { 'Buscar Contacto': [{ error: 'timeout' }] }))[0].json.nuevo === true, 'si Evolution no dice nada del contacto, decide el historial como antes');
}

console.log('');
console.log('=== 3) Leer Mensaje (el telefono de quien lo recomendo) ===');
{
  const r1 = correr('Leer Mensaje', entMsg({ texto: 'Me recomendó José 0990000222' }));
  chk(r1[0].json.numeros.length === 1 && r1[0].json.numeros[0] === '0990000222', 'telefono escrito con 0 adelante', JSON.stringify(r1[0].json.numeros));
  const r2 = correr('Leer Mensaje', entMsg({ texto: '+58 412-000-0333' }));
  chk(r2[0].json.numeros[0] === '584120000333', 'telefono con + y guiones');
  const r3 = correr('Leer Mensaje', entMsg({ texto: 'mi numero es 0990000111' }));
  chk(r3[0].json.numeros.length === 0, 'su PROPIO numero no cuenta');
  const r4 = correr('Leer Mensaje', entMsg({ texto: 'para enviar 30$' }));
  chk(r4[0].json.numeros.length === 0, 'un monto no es telefono');
  const r5 = correr('Leer Mensaje', entMsg({ tipo: 'contacto', vcards: ['BEGIN:VCARD\nFN:Jose\nTEL;type=CELL;waid=593990000222:+593 99 000 0222\nEND:VCARD'] }));
  chk(r5[0].json.numeros.length === 1 && r5[0].json.numeros[0] === RECOM, 'contacto compartido (vcard)', JSON.stringify(r5[0].json.numeros));
  chk(correr('Leer Mensaje', entMsg({ tipo: 'imagen' }))[0].json.tieneFoto === true, 'una foto se marca para leerla');
}

console.log('');
console.log('=== 4) Buscar Recomendador ===');
{
  const base = {
    'Clientes Detal': [{ whatsapp: RECOM, nombre: 'Jose Prueba', activo: true }],
    'Perfiles Detal': [{}],
    'Grupos Mayor': [{ nombre: 'Mayor Prueba', cliente_whatsapp: '584120000999,584120000888' }],
    'Redis Leer Recomendador Antes': [{}]
  };
  const r1 = correr('Buscar Recomendador', entMsg(), Object.assign({ 'Leer Mensaje': [{ numeros: ['0990000222'] }] }, base));
  const g1 = JSON.parse(r1[0].json.guardar);
  chk(g1.conocido === true && g1.nombre === 'Jose Prueba' && g1.origen === 'detal', '0990000222 = 593990000222 (cliente del detal)', g1.nombre);
  const g2 = JSON.parse(correr('Buscar Recomendador', entMsg(), Object.assign({}, base, { 'Leer Mensaje': [{ numeros: ['584120000888'] }] }))[0].json.guardar);
  chk(g2.conocido === true && g2.origen === 'mayor', 'el 2do numero de un grupo del mayor tambien cuenta');
  const g3 = JSON.parse(correr('Buscar Recomendador', entMsg(), Object.assign({}, base, { 'Leer Mensaje': [{ numeros: ['593990000777'] }] }))[0].json.guardar);
  chk(g3.conocido === false, 'numero que no es cliente -> conocido: no');
  const antes = { 'Redis Leer Recomendador Antes': [{ recomienda: JSON.stringify(g1) }] };
  const g4 = JSON.parse(correr('Buscar Recomendador', entMsg(), Object.assign({}, base, antes, { 'Leer Mensaje': [{ numeros: ['593990000777'] }] }))[0].json.guardar);
  chk(g4.conocido === true && g4.numero === '0990000222', 'si ya tenia uno conocido, un numero desconocido despues NO lo borra');
}

console.log('');
console.log('=== 5) Guardar Cedula (lo que leyo la IA) ===');
{
  const ia = o => ({ 'Leer Cedula': [{ content: '```json\n' + JSON.stringify(o) + '\n```' }] });
  const g1 = JSON.parse(correr('Guardar Cedula', entMsg(), Object.assign(ia({ es_documento: true, tipo: 'cedula de Venezuela', primer_nombre: 'MARIA', primer_apellido: 'PRUEBA', motivo: '' }), { 'Redis Leer Cedula Antes': [{}] }))[0].json.guardar);
  chk(g1.ok === true && g1.nombre === 'Maria Prueba', 'cedula buena -> primer nombre + primer apellido', g1.nombre);
  const gx = JSON.parse(correr('Guardar Cedula', entMsg(), Object.assign(ia({ es_documento: true, primer_nombre: 'JOSÉ LUIS', primer_apellido: 'ÑÁÑEZ GARCÍA' }), { 'Redis Leer Cedula Antes': [{}] }))[0].json.guardar);
  chk(gx.nombre === 'José Ñáñez', 'si la IA manda de mas, solo la 1ra palabra de cada uno (con tildes)', gx.nombre);
  const gy = JSON.parse(correr('Guardar Cedula', entMsg(), Object.assign(ia({ es_documento: true, primer_nombre: 'MARIA', primer_apellido: 'no visible' }), { 'Redis Leer Cedula Antes': [{}] }))[0].json.guardar);
  chk(gy.ok === true && gy.nombre === '', 'sin apellido visible -> sin nombre (se usa el de WhatsApp)');
  chk(!('numero' in g1) && !/\d{6,}/.test(JSON.stringify(g1).replace(/"ts":\d+/, '')), 'NO se guarda el numero de la cedula');
  const g2 = JSON.parse(correr('Guardar Cedula', entMsg(), Object.assign(ia({ es_documento: false, motivo: 'captura de chat' }), { 'Redis Leer Cedula Antes': [{ cedula: JSON.stringify(g1) }] }))[0].json.guardar);
  chk(g2.ok === true && g2.nombre === 'Maria Prueba', 'otra foto que no es cedula NO borra la buena');
  const g3 = JSON.parse(correr('Guardar Cedula', entMsg(), { 'Leer Cedula': [{ content: 'no se' }], 'Redis Leer Cedula Antes': [{}] })[0].json.guardar);
  chk(g3.ok === false, 'respuesta rara de la IA -> no es cedula (no revienta)');
}

console.log('');
console.log('=== 6) Revisar Completo (aviso a Kelvin) ===');
{
  const ced = { ok: true, nombre: 'MARIA PRUEBA', tipo: 'cedula de Venezuela' };
  const rec = { numero: RECOM, conocido: true, nombre: 'Jose Prueba', origen: 'detal' };
  const est = { 'Redis Leer Estado': [{ estado: JSON.stringify({ inicio: 1, pushName: 'Mari' }) }] };
  chk(correr('Revisar Completo', entMsg(), Object.assign({ 'Redis Leer Cedula': [{ cedula: JSON.stringify(ced) }], 'Redis Leer Recomendador': [{}] }, est)).length === 0, 'solo la foto -> todavia no avisa');
  const r = correr('Revisar Completo', entMsg(), Object.assign({ 'Redis Leer Cedula': [{ cedula: JSON.stringify(ced) }], 'Redis Leer Recomendador': [{ recomienda: JSON.stringify(rec) }] }, est));
  const a = r[0].json.aviso;
  chk(/ENSAYO/.test(a) && /CLIENTE NUEVO PARA APROBAR/.test(a), 'foto + telefono -> aviso (con ENSAYO)');
  chk(/MARIA PRUEBA/.test(a) && /\+593990000111/.test(a) && /es cliente: Jose Prueba/.test(a), '  con nombre, su telefono y quien lo recomendo');
  chk(/sí\*/.test(a) && /\*no\*/.test(a), '  y como aprobar (sí / no)');
  chk(r[0].json.claveAvisado.endsWith(':11'), '  clave de "ya avisado" por combinacion', r[0].json.claveAvisado);
  const r2 = correr('Revisar Completo', entMsg(), Object.assign({ 'Redis Leer Cedula': [{ cedula: JSON.stringify({ ok: false, motivo: 'captura de chat' }) }], 'Redis Leer Recomendador': [{ recomienda: JSON.stringify(Object.assign({}, rec, { conocido: false })) }] }, est));
  chk(/No parece una cédula/.test(r2[0].json.aviso) && /NO está en mis listas/.test(r2[0].json.aviso), 'lo que falla sale con ⚠️');
  chk(r2[0].json.claveAvisado.endsWith(':00'), '  otra combinacion = otro aviso');
  chk(JSON.parse(r[0].json.avisoJson).jid === NUEVO, 'lo que se anota del aviso trae el chat del cliente');
  chk(correr('Revisar Completo', entMsg(), { 'Redis Leer Cedula': [{ cedula: JSON.stringify(ced) }], 'Redis Leer Recomendador': [{ recomienda: JSON.stringify(rec) }], 'Redis Leer Estado': [{ estado: JSON.stringify({ hecho: true }) }] }).length === 0, 'ya aprobado -> no avisa de nuevo');
}

console.log('');
console.log('=== 7) Decidir Recordatorio (a los 15 min) ===');
{
  const inicio = Date.now() - 16 * 60000;
  const est = { 'Redis Leer Estado 2': [{ estado: JSON.stringify({ inicio, pushName: 'Mari' }) }] };
  const hist = recs => [{ messages: { total: recs.length, records: recs } }];
  const plantilla = { key: { fromMe: true, id: 'ABCD1' }, messageTimestamp: Math.floor(inicio / 1000) + 2, message: { conversation: 'Gracias por comunicarte con *Cambios JK* 🚛' } };
  const nada = Object.assign({ 'Redis Leer Cedula 2': [{}], 'Redis Leer Recomendador 2': [{}], 'Historial Despues': hist([plantilla]), 'Historial Despues Telefono': hist([]) }, est);
  const r1 = correr('Decidir Recordatorio', entMsg(), nada);
  chk(r1.length === 1 && r1[0].json.destino === GRUPO, 'falta todo -> en ENSAYO va al grupo (no al cliente)');
  chk(/Foto de su Cédula/.test(r1[0].json.texto) && /persona que te recomendó/.test(r1[0].json.texto) && /NO será atendido/.test(r1[0].json.texto), '  con los 2 requisitos y "NO será atendido"');
  chk(correr('Decidir Recordatorio', entMsg(), nada, { real: true })[0].json.destino === NUEVO, 'en REAL va al cliente');
  const conCed = Object.assign({}, nada, { 'Redis Leer Cedula 2': [{ cedula: JSON.stringify({ ok: true }) }] });
  const r2 = correr('Decidir Recordatorio', entMsg(), conCed);
  chk(!/Foto de su Cédula/.test(r2[0].json.texto) && /recomendó/.test(r2[0].json.texto), 'ya mando la cedula -> solo pide el telefono');
  const malCed = Object.assign({}, nada, { 'Redis Leer Cedula 2': [{ cedula: JSON.stringify({ ok: false }) }], 'Redis Leer Recomendador 2': [{ recomienda: JSON.stringify({ numero: RECOM }) }] });
  chk(/no se ve como una cédula/.test(correr('Decidir Recordatorio', entMsg(), malCed)[0].json.texto), 'la foto no era cedula -> se la vuelve a pedir');
  const completo = Object.assign({}, nada, { 'Redis Leer Cedula 2': [{ cedula: JSON.stringify({ ok: true }) }], 'Redis Leer Recomendador 2': [{ recomienda: JSON.stringify({ numero: RECOM }) }] });
  chk(correr('Decidir Recordatorio', entMsg(), completo).length === 0, 'mando todo -> no se le recuerda nada');
  const kelvin = Object.assign({}, nada, { 'Historial Despues Telefono': hist([{ key: { fromMe: true, id: 'ABCD2' }, messageTimestamp: Math.floor(Date.now() / 1000) - 60, message: { conversation: 'Buenos dias, en que le ayudo?' } }]) });
  chk(correr('Decidir Recordatorio', entMsg(), kelvin).length === 0, 'Kelvin ya le escribio a mano -> NO se le recuerda');
  const bot = Object.assign({}, nada, { 'Historial Despues': hist([plantilla, { key: { fromMe: true, id: '3EB0AAAA' }, messageTimestamp: Math.floor(Date.now() / 1000) - 60, message: { conversation: 'algo del bot' } }]) });
  chk(correr('Decidir Recordatorio', entMsg(), bot).length === 1, 'la plantilla automatica y el bot NO cuentan como Kelvin');
  chk(correr('Decidir Recordatorio', entMsg(), Object.assign({}, nada, { 'Redis Leer Estado 2': [{ estado: JSON.stringify({ inicio, no: true }) }] })).length === 0, 'Kelvin dijo que no -> nada');
}

console.log('');
console.log('=== 8) Decidir Aprobacion (Kelvin cita el aviso) ===');
{
  const info = { 'Redis Leer Aviso Registro': [{ registroAviso: JSON.stringify({ jid: NUEVO, alt: NUEVO_T, nombre: 'MARIA PRUEBA' }) }], 'Redis Leer Estado Aprobar': [{ estado: JSON.stringify({ inicio: 1 }) }] };
  const ap = (texto, real) => correr('Decidir Aprobacion', { modo: 'aprobar', stanzaId: 'AV1', texto }, info, { real });
  const e1 = ap('Sí', false);
  chk(e1.length === 1 && e1[0].json.accion === 'grupo' && /ENSAYO/.test(e1[0].json.confirmacion), 'ENSAYO + sí -> solo dice lo que haria');
  chk(JSON.parse(e1[0].json.estadoFinal).hecho !== true, '  y NO lo marca como agregado');
  const r1 = ap('si', true);
  chk(r1[0].json.accion === 'agregar', 'REAL + si -> agregar');
  chk(r1[0].json.filas.length === 2 && r1[0].json.filas[0] === '111222333444555' && r1[0].json.filas[1] === '593990000111', '  2 filas: su LID y su telefono', JSON.stringify(r1[0].json.filas));
  chk(/¿En qué puedo ayudarle hoy\?/.test(r1[0].json.saludo), '  saludo: "¿En qué puedo ayudarle hoy?"');
  chk(JSON.parse(r1[0].json.estadoFinal).hecho === true, '  y queda marcado como aprobado');
  const n1 = ap('no', true);
  chk(n1[0].json.accion === 'grupo' && JSON.parse(n1[0].json.estadoFinal).no === true, 'REAL + no -> no se agrega y el bot no le escribe');
  chk(ap('espera que reviso', true).length === 0, 'un comentario -> nada');
  chk(correr('Decidir Aprobacion', { modo: 'aprobar', stanzaId: 'X', texto: 'si' }, { 'Redis Leer Aviso Registro': [{}], 'Redis Leer Estado Aprobar': [{}] }, { real: true }).length === 0, 'citando otra cosa -> nada');
  const ya = correr('Decidir Aprobacion', { modo: 'aprobar', stanzaId: 'AV1', texto: 'si' }, Object.assign({}, info, { 'Redis Leer Estado Aprobar': [{ estado: JSON.stringify({ hecho: true }) }] }), { real: true });
  chk(ya[0].json.accion === 'grupo' && /Ya estaba agregado/.test(ya[0].json.confirmacion), 'un 2do "si" -> "ya estaba agregado" (no duplica)');
}

console.log('');
console.log('=== 9) El bot principal: a quien le pasa al registro ===');
{
  const permitidos = Array.from({ length: 12 }, (_, i) => '5939900005' + String(10 + i));
  function filtrar({ jid = NUEVO, alt = NUEVO_T, fromMe = false, id = 'ACX1', message = { conversation: 'Buenos días' }, contextInfo = null,
                     lista = permitidos, gruposMayor = [], regEstado = null, regAviso = '' } = {}) {
    const data = { key: { remoteJid: jid, remoteJidAlt: alt, fromMe, id }, pushName: 'Cliente Prueba', messageTimestamp: Math.floor(Date.now() / 1000), message };
    if (contextInfo) data.contextInfo = contextInfo;
    const items = [{ json: { body: { data } } }];
    const tablas = {
      'Clientes Detal Permitidos': lista.map(w => ({ whatsapp: w })), 'Perfiles Detal App': [],
      'Redis Leer Pausa': [{}], 'Redis Leer Aviso': [{}], 'Grupos Mayor': gruposMayor,
      'Redis Leer Registro': [regEstado ? { registroEstado: JSON.stringify(regEstado) } : {}],
      'Redis Leer Registro Aviso': [regAviso ? { registroAviso: regAviso } : {}]
    };
    const $ = n => {
      if (n === 'Webhook Evolution API') return { all: () => items, first: () => items[0] };
      if (!(n in tablas)) throw new Error('Node "' + n + '" not executed');
      const its = tablas[n].map(json => ({ json }));
      return { all: () => its, first: () => its[0] };
    };
    return new Function('$input', '$', codeBot('Solo Estos Numeros'))({ all: () => [{ json: {} }] }, $);
  }
  const r1 = filtrar();
  chk(r1.length === 1 && r1[0].json.accionPausa === 'registro' && r1[0].json.modo === 'mensaje', 'numero que no esta en la lista -> al registro');
  chk(r1[0].json.jid === NUEVO && r1[0].json.alt === NUEVO_T && r1[0].json.texto === 'Buenos días', '  con su chat, su telefono y lo que escribio');
  const foto = filtrar({ message: { imageMessage: { caption: '0990000222' } } });
  chk(foto[0].json.tipo === 'imagen' && foto[0].json.texto === '0990000222', 'foto con pie -> tipo imagen + el pie como texto');
  const vc = filtrar({ message: { contactMessage: { vcard: 'BEGIN:VCARD\nTEL;waid=593990000222:+593990000222\nEND:VCARD' } } });
  chk(vc[0].json.tipo === 'contacto' && vc[0].json.vcards.length === 1, 'contacto compartido -> con su vcard');
  const ok = filtrar({ jid: permitidos[0] + '@s.whatsapp.net', alt: '' });
  chk(ok.length === 1 && ok[0].json.accionPausa === 'seguir', 'cliente de la lista -> sigue normal (no al registro)');
  chk(filtrar({ gruposMayor: [{ grupo_jid: 'g@g.us', cliente_whatsapp: '593990000111' }] }).length === 0, 'numero de un cliente del MAYOR -> nada');
  chk(filtrar({ regEstado: { no: true } }).length === 0, 'ya revisado (no es nuevo) -> nada, ni se llama al registro');
  chk(filtrar({ regEstado: { hecho: true } }).length === 0, 'ya aprobado (pero aun no carga la lista) -> nada');
  chk(filtrar({ lista: permitidos.slice(0, 3) }).length === 0, 'lista casi vacia (algo raro) -> nada');
  chk(filtrar({ jid: 'otro@g.us' }).length === 0, 'un grupo cualquiera -> nada');
  // Kelvin cita el aviso en Notificaciones Clientes
  const cita = { stanzaId: '3EB0AVISO1', participant: 'x@lid' };
  const ap = filtrar({ jid: GRUPO, alt: '', fromMe: true, id: 'KELVIN01', message: { conversation: 'si' }, contextInfo: cita, regAviso: '{"jid":"x"}' });
  chk(ap.length === 1 && ap[0].json.accionPausa === 'registro' && ap[0].json.modo === 'aprobar' && ap[0].json.stanzaId === '3EB0AVISO1', 'Kelvin cita el aviso con "si" -> aprobar');
  const opera = filtrar({ jid: GRUPO, alt: '', fromMe: false, id: 'OPER01', message: { conversation: 'si' }, contextInfo: cita, regAviso: '{"jid":"x"}' });
  chk(!opera.length || opera[0].json.accionPausa !== 'registro', 'la operadora (no Kelvin) -> no aprueba');
  const otra = filtrar({ jid: GRUPO, alt: '', fromMe: true, id: 'KELVIN02', message: { conversation: 'ok' }, contextInfo: cita, regAviso: '' });
  chk(!otra.length || otra[0].json.accionPausa !== 'registro', 'citando algo que NO es un aviso de cliente nuevo -> como antes');
}

console.log('');
console.log(fallos ? ('FALLARON ' + fallos) : 'TODO OK');
process.exit(fallos ? 1 : 0);
