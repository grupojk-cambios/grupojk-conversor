// Prueba de los clientes del mayor que CAMBIAN DE NUMERO (31/12). Corre el codigo real de workflow_mayor.json, siguiendo sus conexiones,
// con Supabase, Redis y WhatsApp de mentira. Todos los datos son INVENTADOS: el repositorio es publico.
// Correr con:  node test_cambio_numero.mjs
import { readFileSync } from 'fs';
const wf = JSON.parse(readFileSync('workflow_mayor.json', 'utf8').replace(/^﻿/, ''));
const nodo = n => wf.nodes.find(x => x.name === n);
const sale = (n, i) => ((((wf.connections[n] || {}).main || [])[i || 0]) || []).map(c => c.node);
let fallos = 0;
const chk = (ok, que, detalle) => { if (!ok) fallos++; console.log('  ' + (ok ? 'OK   ' : 'FALLO') + ' ' + que + (ok ? '' : '   -> ' + JSON.stringify(detalle))); };

const GRUPO = '120363000000000001@g.us', OTRO = '120363000000000002@g.us', BANCO = '120363000000000003@g.us';
const CLI = '593990000001', OPE = '593990000002', ASE = '593990000003', NUEVO = '593990000099', COBRADOR = '593990000050';
const base = () => [
  { grupo_jid: GRUPO, nombre: 'Ana Prueba PEDIDOS', tipo: 'cliente', activo: true, publicar: true, proveedor: false, cliente_whatsapp: CLI, operador_extra_whatsapp: OPE, operadora_whatsapp: ASE, operadores_caja: null },
  { grupo_jid: OTRO, nombre: 'Beto Prueba PEDIDOS', tipo: 'cliente', activo: true, publicar: true, proveedor: false, cliente_whatsapp: '593990000011', operador_extra_whatsapp: null, operadora_whatsapp: ASE, operadores_caja: null },
  { grupo_jid: BANCO, nombre: 'PICHINCHA', tipo: 'destino', activo: true, operadores_caja: ['593990000060'] }];
const fila = (rol, numero, nombre, grupo) => ({ id: 1, grupo_jid: grupo || GRUPO, autor_rol: rol, autor_numero: numero, datos: { autor_nombre: nombre } });
const historia = () => [fila('cliente', CLI, 'Envíos Prueba'), fila('operador_extra', OPE, 'Rosita Ejemplo'), fila('operadora', ASE, 'Atención Al cliente JK'), fila('kelvin', null, 'Dueño Ejemplo')];

let seq = 0;
function mundo(o) { return Object.assign({ grupos: base(), filas: historia(), redis: {}, enviados: [] }, o || {}); }
// Un mensaje que llega: devuelve lo que entendio el bot. "viejo" = la fila del grupo que traia el bot principal (puede estar atrasada).
function llega(w, { de = NUEVO, lid = '700000000000099', nombre = 'ENVIOS  PRUEBA 🌻', message = { conversation: 'Buenas, hay tasa para Brasil?' }, grupo = GRUPO, viejo, key, borrado } = {}) {
  const g = viejo || JSON.parse(JSON.stringify(w.grupos.find(x => x.grupo_jid === grupo)));
  const data = { key: Object.assign({ id: 'PRUEBA' + (++seq), remoteJid: grupo, fromMe: false, participant: lid ? lid + '@lid' : undefined, participantAlt: de ? de + '@s.whatsapp.net' : undefined }, key || {}), pushName: nombre, message, messageTimestamp: 1767200000 };
  if (borrado) data.borrado = true;
  const hechos = {}, visto = [];
  let entendido = null;
  const $ = n => { if (!hechos[n]) throw new Error('nodo sin correr ' + n); return { first: () => hechos[n][0], all: () => hechos[n] }; };
  const expr = (t, json) => typeof t === 'string' && t.startsWith('={{') ? new Function('$json', '$', 'return (' + t.slice(3, t.lastIndexOf('}}')) + ')')(json, $) : t;
  const correr = (n, items) => {
    if (n === 'Entender Mensaje') { const r = new Function('$input', nodo(n).parameters.jsCode)({ first: () => items[0] }); entendido = r.length ? r[0].json : null; visto.push(n); return; }
    const x = nodo(n), p = x.parameters, j = (items[0] || {}).json || {}; let out = items, rama = 0; visto.push(n);
    if (x.type.endsWith('.code')) out = new Function('$input', '$', p.jsCode)({ first: () => items[0], all: () => items }, $);
    else if (x.type.endsWith('.if')) {
      const c = p.conditions.boolean ? expr(p.conditions.boolean[0].value1, j) === true : expr(p.conditions.conditions[0].leftValue, j) === p.conditions.conditions[0].rightValue;
      rama = c ? 0 : 1;
    } else if (x.type.endsWith('.redis')) {
      const k = expr(p.key, j);
      if (w.redisCaido) out = [{ json: { error: 'redis' } }];
      else if (p.operation === 'get') out = [{ json: { [p.propertyName]: w.redis[k] === undefined ? null : String(w.redis[k]) } }];
      else { w.redis[k] = (w.redis[k] || 0) + 1; out = [{ json: { [k]: w.redis[k] } }]; }
    } else if (x.type.endsWith('.supabase')) {
      if (p.operation === 'update') {
        const conds = p.filters.conditions.map(c => [expr(c.keyName, j), expr(c.keyValue, j)]), f = p.fieldsUi.fieldValues[0];
        out = w.grupos.filter(r => conds.every(([k, v]) => String(r[k]) === v)).map(r => { r[expr(f.fieldId, j)] = expr(f.fieldValue, j); return { json: JSON.parse(JSON.stringify(r)) }; });
      } else if (p.tableId === 'grupos_mayor') out = w.gruposCaidos ? [{ json: { error: 'x' } }] : w.grupos.map(r => ({ json: JSON.parse(JSON.stringify(r)) }));
      else { w.consulta = expr(p.filterString, j); out = w.filasCaidas ? [{ json: { error: 'x' } }] : w.filas.length ? w.filas.map(json => ({ json })) : [{ json: {} }]; }
      if (n === '1.5 Quien Usa ese Nombre' && w.antesDeGuardar) w.antesDeGuardar(w);
    } else if (x.type.endsWith('.httpRequest')) { w.enviados.push(JSON.parse(expr(p.jsonBody, j))); out = [{ json: {} }]; }
    hechos[n] = out;
    if (out.length) for (const s of [...sale(n, rama)].sort((a, b) => nodo(a).position[1] - nodo(b).position[1])) correr(s, out);   // n8n: primero la rama de mas arriba
  };
  correr('1.1 Revisar Autor', [{ json: { grupo: g, data } }]);
  return { e: entendido, visto };
}
const cli = w => w.grupos[0].cliente_whatsapp;

console.log('=== El cliente escribe desde otro numero, con su mismo nombre ===');
{
  const w = mundo(), r = llega(w);
  chk(r.e.autor_rol === 'cliente' && r.e.autor_numero === NUEVO, 'ese mismo mensaje se atiende como del cliente', r.e);
  chk(cli(w) === CLI + ',' + NUEVO, 'el numero queda agregado y el de antes sigue', cli(w));
  chk(w.enviados.length === 1 && /CAMBIO DE NÚMERO/.test(w.enviados[0].text) && /Ana Prueba PEDIDOS/.test(w.enviados[0].text) && /termina en 0099/.test(w.enviados[0].text) && !w.enviados[0].text.includes(NUEVO), 'un aviso con el grupo, el nombre y los 4 ultimos digitos', w.enviados);
  chk(r.visto.indexOf('1.8a Agregar al Grupo') < r.visto.indexOf('Entender Mensaje'), 'primero se agrega y despues se atiende', r.visto);
  const r2 = llega(w);
  chk(r2.e.autor_rol === 'cliente' && r2.visto.join() === '1.1 Revisar Autor,1.2 Es un Numero Nuevo?,Entender Mensaje' && w.enviados.length === 1, 'el siguiente mensaje va directo, sin otro aviso', r2.visto);
  chk(w.consulta === 'or=(grupo_jid.eq."' + GRUPO + '",autor_numero.eq.' + NUEVO + ')&order=id.desc', 'la consulta pide ese grupo y ese numero', w.consulta);
}
{
  const w = mundo(), viejo = base()[0]; llega(w, { viejo }); const r = llega(w, { viejo });
  chk(cli(w) === CLI + ',' + NUEVO && w.enviados.length === 1 && r.e.autor_rol === 'cliente', 'dos mensajes seguidos (el 2do con el grupo atrasado): no se duplica, no se repite el aviso, y se atiende', [cli(w), w.enviados.length, r.e.autor_rol]);
}
{
  const w = mundo({ antesDeGuardar: x => { x.grupos[0].cliente_whatsapp = CLI + ',593990000077'; } }), r = llega(w);
  chk(cli(w) === CLI + ',593990000077' && !w.enviados.length && r.e.autor_rol === 'cliente', 'si alguien cambio la fila en ese momento, no se pisa', [cli(w), w.enviados]);
  w.antesDeGuardar = null; llega(w);
  chk(cli(w) === CLI + ',593990000077,' + NUEVO && w.enviados.length === 1, '   ...y con el mensaje siguiente si se agrega', cli(w));
}
{
  const w = mundo(), r = llega(w, { nombre: 'rosita ejemplo' });
  chk(r.e.autor_rol === 'operador_extra' && w.grupos[0].operador_extra_whatsapp === OPE + ',' + NUEVO && cli(w) === CLI, 'el operador del cliente: se agrega en SU columna', w.grupos[0]);
  const w2 = mundo(), r2 = llega(w2, { message: { imageMessage: { caption: '' } } });
  chk(r2.e.autor_rol === 'cliente' && r2.e.tipo === 'captura', 'tambien si lo primero que manda es una foto', r2.e);
  const w3 = mundo(), r3 = llega(w3, { de: '' });
  chk(r3.e.autor_rol === 'cliente' && cli(w3) === CLI + ',700000000000099', 'si WhatsApp solo da su numero interno (LID), se agrega ese', cli(w3));
}
{
  const w = mundo(); llega(w); w.grupos[0].cliente_whatsapp = CLI; const r = llega(w);
  chk(cli(w) === CLI && r.e.autor_rol === 'otro' && w.enviados.length === 1, 'si Kelvin quita el numero, no se vuelve a agregar ni a atender', [cli(w), r.e.autor_rol, w.enviados.length]);
}

console.log('=== Otro nombre: no se atiende y se avisa una vez ===');
{
  const w = mundo(), r = llega(w, { nombre: 'Otra Persona' }); llega(w, { nombre: 'Otra Persona' });
  chk(r.e.autor_rol === 'otro' && cli(w) === CLI, 'no pasa a cliente', r.e.autor_rol);
  chk(w.enviados.length === 1 && /NÚMERO NO REGISTRADO/.test(w.enviados[0].text) && /termina en 0099/.test(w.enviados[0].text) && !w.enviados[0].text.includes(NUEVO), 'un solo aviso por numero y grupo', w.enviados);
  llega(w, { nombre: 'Otra Persona', grupo: OTRO }); chk(w.enviados.length === 2, 'en otro grupo si se avisa', w.enviados.length);
  llega(w); chk(cli(w) === CLI + ',' + NUEVO && w.enviados.length === 3, 'si despues se pone el nombre del cliente, se agrega y se avisa', cli(w));
}
for (const n of ['', '.', '🔥', 'D', 'Cliente', 'Cambios', 'Maria', 'Gracias a Dios', '593990000099', '700000000000099@lid', 'Atención Al cliente JK', 'Cambios Jk']) {
  const w = mundo(); w.filas.push(fila('cliente', CLI, n)); const r = llega(w, { nombre: n });
  chk(r.e.autor_rol === 'otro' && cli(w) === CLI && w.enviados.length === 1, 'el nombre ' + JSON.stringify(n) + ' no prueba nada, aunque el cliente use el mismo', r.e.autor_rol);
}
for (const [que, f] of [['el cliente y su operador', fila('operador_extra', OPE, 'Envios Prueba')], ['la operadora', fila('operadora', ASE, 'Envios Prueba')], ['Kelvin', fila('kelvin', null, 'Envios Prueba')], ['otro desconocido', fila('otro', '593990000088', 'Envios Prueba')]]) {
  const w = mundo(); w.filas.push(f); const r = llega(w);
  chk(r.e.autor_rol === 'otro' && cli(w) === CLI, 'si ese nombre tambien lo usa ' + que + ', no prueba nada', r.e.autor_rol);
}
{
  const w = mundo({ filas: [fila('cliente', '593990000077', 'Envios Prueba')] }), r = llega(w);
  chk(r.e.autor_rol === 'otro' && cli(w) === CLI, 'el nombre de un numero que ya no esta en el grupo no prueba nada', r.e.autor_rol);
  const w2 = mundo({ filas: [fila('cliente', '593990000011', 'Envios Prueba', OTRO)] }), r2 = llega(w2);
  chk(r2.e.autor_rol === 'otro', 'el nombre tiene que ser de ESE grupo, no de otro', r2.e.autor_rol);
}

console.log('=== No se toca nada ===');
{
  const quieto = (que, op, m) => { const w = mundo(m); const antes = JSON.stringify(w.grupos), r = llega(w, op); chk(JSON.stringify(w.grupos) === antes && !w.enviados.length && (!r.e || r.e.autor_rol !== 'cliente' || op.de === CLI), que, [w.enviados, r.e && r.e.autor_rol]); return r; };
  const r = quieto('el cliente de siempre', { de: CLI }); chk(r.visto.length === 3, '   ...y no consulta nada', r.visto);
  quieto('la operadora', { de: ASE });
  quieto('Kelvin', { key: { fromMe: true } });
  quieto('un numero registrado en otro grupo', { de: '593990000011' });
  quieto('un cobrador registrado', { de: '593990000060' });
  quieto('alguien que escribe en los grupos de los bancos', { de: COBRADOR }, { filas: historia().concat(fila('otro', COBRADOR, 'Envios Prueba', BANCO)) });
  quieto('un sticker', { message: { stickerMessage: {} } });
  quieto('una reaccion', { message: { reactionMessage: { text: '👍' } } });
  quieto('un mensaje del sistema', { message: { protocolMessage: {} } });
  quieto('una edicion', { message: { secretEncryptedMessage: { targetMessageKey: { id: 'X' } } } });
  quieto('un borrado', { borrado: true });
  quieto('un mensaje sin autor', { de: '', lid: '' });
  quieto('Supabase no responde (grupos)', {}, { gruposCaidos: true });
  quieto('Supabase no responde (guardado)', {}, { filasCaidas: true });
  quieto('Redis no responde: no se agrega a ciegas', {}, { redisCaido: true });
  const prov = base(); prov[0].proveedor = true; quieto('un grupo de proveedor', {}, { grupos: prov });
  const inac = base(); inac[0].activo = false; quieto('un grupo inactivo', {}, { grupos: inac });
  quieto('un grupo de banco', { grupo: BANCO });
}

console.log('=== Cableado ===');
chk(sale('¿Es Audio?', 1).join() === '1.1 Revisar Autor' && sale('Poner Texto del Audio').join() === '1.1 Revisar Autor', 'los mensajes y las notas de voz pasan primero por la revision');
{
  const nuevos = wf.nodes.filter(n => /^1\.\d/.test(n.name));
  chk(nuevos.length === 13 && nuevos.every(n => wf.nodes.every(o => o === n || o.type.endsWith('stickyNote') || Math.abs(o.position[0] - n.position[0]) >= 200 || Math.abs(o.position[1] - n.position[1]) >= 120)), 'nodos numerados y separados', nuevos.length);
  chk(nuevos.every(n => wf.nodes.filter(o => o.id === n.id).length === 1), 'los nodos nuevos no repiten id');
}
console.log(fallos ? '\n' + fallos + ' FALLOS' : '\nTODO BIEN'); process.exit(fallos ? 1 : 0);
