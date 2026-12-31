
const _strip = s => s ? String(s).replace(/^\d+[\w\.]*\s*/, '') : '';
const _findNode = (nodes, n) => (nodes || []).find(x => x.name === n || _strip(x.name) === _strip(n));
const _getConn = (conns, n) => {
  if (!conns) return null;
  const k = Object.keys(conns).find(x => x === n || _strip(x) === _strip(n));
  return k ? Reflect.get(conns, k) : null;
};
// Prueba de la FASE 2 del mayor: el bot publica los RST/RCT en los grupos de los bancos
// (reglas de "EJEMPLOS PARA EL BOT/protocolo_rst_rct.md" y de Kelvin, 24/11).
//
// Lo que se vigila:
//   - los ejemplos del manual (7 bancos + RCT + Guayaquil sin etiquetas) se entienden y se validan por banco;
//   - MODO ENSAYO: nada sale a bancos ni a clientes, todo va junto al grupo de avisos (con codigos tapados);
//   - modo real: bloque al grupo del banco (en horario) o a COBRAR MAÑANA (de noche), con "cobrar hoy" para los
//     bancos que se vencen el mismo dia (todos menos Guayaquil y Produbanco), sticker y mensajes al cliente;
//   - el banco responde "Verificar" o "se dañó" a UNA publicacion nuestra -> se le avisa al cliente;
//   - lista blanca: solo se escribe a avisos, a los grupos de la tabla y al grupo del propio cliente.
//
// Todos los datos son INVENTADOS (el repositorio es publico). Correr con:  node test_mayor_publicar.mjs

import { readFileSync } from 'fs';
import * as motor from './src/motor.js';
const motorSinExport = readFileSync('src/motor.js', 'utf8').replace(/^﻿/, '').replace(/^export\s+function\s+/gm, 'function ');

const wf = JSON.parse(readFileSync('workflow_mayor.json', 'utf8').replace(/^﻿/, ''));
const bot = JSON.parse(readFileSync('workflow_bot_whatsapp_v12.json', 'utf8').replace(/^﻿/, ''));
const nodo = (w, n) => _findNode(w.nodes, n);
const code = n => nodo(wf, n).parameters.jsCode;
const SALTO = String.fromCharCode(10);

let fallos = 0;
const chk = (ok, etiqueta, detalle) => { if (!ok) fallos++; console.log('  ' + (ok ? 'OK   ' : 'FALLO') + ' ' + etiqueta.padEnd(76) + ' ' + (detalle || '')); };

const AVISOS = '120363413942097019@g.us';
const GRUPO = { grupo_jid: '120363000000000001@g.us', nombre: 'Cliente Prueba PEDIDOS JK', tipo: 'cliente', cliente_whatsapp: '593990000001',
                operador_extra_whatsapp: '593990000002', operadora_whatsapp: '593990000003', publicar: true };
const DESTINOS = ['PICHINCHA', 'GUAYAQUIL', 'PRODUBANCO', 'PACIFICO', 'COOP JEP', 'BOLIVARIANO', 'SOLIDARIO', 'AUSTRO', 'INTERNACIONAL', 'COBRAR MAÑANA']
  .map((nombre, i) => ({ grupo_jid: '1203630000000001' + String(10 + i) + '@g.us', nombre, tipo: 'destino', activo: true }));
const ID = nombre => DESTINOS.find(d => d.nombre === nombre).grupo_jid;
const DEST_DE = jid => (DESTINOS.find(d => d.grupo_jid === jid) || {}).nombre;
const BANCO_GRUPO = { tipo: 'destino', nombre: 'PICHINCHA', grupo_jid: ID('PICHINCHA'), operadora_whatsapp: '593990000003' };

const ABIERTO = '2026-11-24T15:00:00Z';      // martes 10:00 am en Ecuador
const CERRADO = '2026-11-25T03:00:00Z';      // martes 10:00 pm en Ecuador
const DOMINGO_TARDE = '2026-11-29T20:00:00Z'; // domingo 3:00 pm en Ecuador (cerrado)

// Una hoja de tasas de prueba con las MISMAS columnas que la publicada (los precios del mayor de BINANCE y ZELLE salen de aqui).
const CSV_TASAS = ['Pais,Tasa Envio,Margen Envio,Tasa Recibo,Margen Recibo,Factor EUR,ISO Bandera,Código Banco,Nombre Moneda,Margen Envio Mayor,Margen Recibo Mayor,Ciudades,Proveedor,Monto Minimo,Margen Envío VIP,Comisión VIP,Margen Mayor X RST,Margen Mayor 1000',
  'Ecuador,1,3,1,3,,EC,USD,Dólar estadounidense,1,1,,YO,10,,,,',
  'Zelle,1,7,1,6,,US,USD,Dólar estadounidense,3,5,,Prueba,50,,,,',
  'USDT,1,5,1,5,,US,USDT,TetherUS,4.5,3.5,,Prueba,50,,,3,',
  'Venezuela,1067,6,1000,6,,VE,VES,Bolívar,5.5,,,Prueba,10,,,4.5,4',
  'Colombia,3410,6,3400,6,,CO,COP,Peso colombiano,4,,,Prueba,10,,,,',
  'Europa,1,20,1,15,,EU,EUR,Euro,17,1,,Prueba,100,,,,',
  'Merida-Efectivo Venezuela,1,10,1,6,,VE,USD,Dólar estadounidense,7,5,Merida,Prueba,50,,,,',
  'Merida-Efectivo Venezuela,1,10,1,6,,VE,USD,Dólar estadounidense,7,5,El Vigia,Prueba,50,,,,',
  'Efectivo Venezuela-Carabobo,1,10,1,6,,VE,USD,Dólar estadounidense,8,5,Valencia Domicilio gratis,Prueba,100,,,,',
  'Anzoategui-Efectivo Venezuela,1,10,1,6,,VE,USD,Dólar estadounidense,7,5,"Puerto la Cruz, Barcelona, ElTigre",Prueba,200,,,,'].join('\n');
// Cuentas de prueba (inventadas), con las columnas de la hoja.
const CSV_CUENTAS = ['Pais,Metodo,Disponible,Datos,Notas,Detal,Mayor', 'Ecuador,Banco Pichincha,Si,"*Titular Finde*\nPichincha 000-111",,Si,Si', 'Ecuador,Produbanco,Si,"*Titular Semana*\nProdubanco 000-222",,No,Si',
  'Ecuador,Banco Loja,Si,"*Titular Detal*\nLoja 000-333",,Si,No', 'Colombia,Bancolombia,Si,"*Titular Colombia*\n000-444",,Si,Si',
  'Perú,Plin,Si,"*Titular Peru*\n000-555",,Si,Si', 'Venezuela,Banesco,Si,"*BANESCO Prueba*\n000-666\n*0.000 Bs*\n$ 0.000",,No,Si', 'Venezuela,Banesco,Si,"*BANESCO Detal*\n000-777\n*Bs0.000*\n$0.000",,Si,No'].join('\n');
const CAJERO = { estado: 'en_cajero', id_msg_cliente: 'MSGCLIENTE0', fila_id: 70, cliente_nombre: 'Cliente Prueba' };      // el cobrador de JEP ya avisó que está en el cajero
let n = 0;
function evento(texto, extra) {
  extra = extra || {}; n++;
  const key = { remoteJid: extra.jid || GRUPO.grupo_jid, fromMe: !!extra.fromMe, id: extra.id || ('MSG' + n), participant: '123@lid',
                participantAlt: (extra.numero === undefined ? '593990000001' : extra.numero) + '@s.whatsapp.net' };
  if (extra.borrado) return { key, borrado: true };
  const message = extra.mensaje || (extra.imagen ? { imageMessage: { caption: texto || '' } } : { conversation: texto });
  return { key, pushName: 'Alguien', message, contextInfo: extra.cita ? { stanzaId: extra.cita } : undefined, messageTimestamp: 1795000000 + n,
           audio_transcrito: extra.audio ? { segundos: 10 } : undefined };
}
const entender = (texto, extra, grupo) => {
  const out = new Function('$input', code('Entender Mensaje'))({ first: () => ({ json: { grupo: grupo || GRUPO, data: evento(texto, extra) } }) });
  return out.length ? out[0].json : null;
};
const reg0 = fila => (((fila || {}).datos || {}).registros || [])[0];

// Corre la rama de la Fase 2 completa: Entender -> Hace Falta Publicar? -> Decidir Publicacion.
function correr(texto, opciones) {
  const o = opciones || {};
  const grupo = o.grupo || GRUPO;
  const fila = entender(texto, o.extra, grupo);
  if (!fila) return { fila: null, pasa: false, envios: [] };
  const real = Date.now; Date.now = () => new Date(o.hora || ABIERTO).getTime();
  let rbRes = null;
  try {
    const $ = nombre => {
      if (nombre === 'Decidir') return { first: () => ({ json: fila }) };
      if (nombre === 'Cuando lo Llama el Bot') return { first: () => ({ json: { grupo, data: {} } }) };
      if (nombre === 'Guardar en Supabase') return { first: () => ({ json: o.sinGuardar ? { error: 'duplicate key' } : { id: 77 } }) };
      if (nombre === 'Redis Leer Publicacion') return { first: () => ({ json: { pub: (o.pub || o.jep) ? JSON.stringify(o.pub || o.jep) : null } }) };
      if (nombre === 'Redis Leer Temporal') return { first: () => ({ json: { temporal: o.temporal ? JSON.stringify(o.temporal) : null } }) };
      if (nombre === 'Grupos Destino') return { all: () => (o.destinos || DESTINOS).map(json => ({ json })) };
      if (nombre === 'Retiros Recientes') return { all: () => (o.recientes || []).map(json => ({ json })) };
      if (nombre === 'Redis Leer Sin Banco') return { first: () => ({ json: { sinBanco: o.sinBanco ? JSON.stringify(o.sinBanco) : null } }) };
      if (nombre === 'Leer Tasas' && hfRes[0] && hfRes[0].json.motivo === 'cuenta_dia') return { first: () => ({ json: { data: o.cuentas === undefined ? CSV_CUENTAS : o.cuentas } }) };
      if (nombre === 'Leer Paises Activos'){ if (!(hfRes[0] && hfRes[0].json.motivo === 'cuenta_dia')) throw new Error('el nodo Leer Paises Activos no corrio'); return { first: () => ({ json: { data: o.tasas || CSV_TASAS } }) }; }
      if (nombre === 'Redis Leer Monedas') return { first: () => ({ json: { monedas: o.monedas ? JSON.stringify(o.monedas) : null } }) };
      if (nombre === 'Pedidos de Moneda') return { all: () => (o.filasMoneda || [{}]).map(json => ({ json })) };
      if (nombre === 'Leer Tasas') return { first: () => ({ json: { data: o.sinTasas ? '' : (o.tasas || CSV_TASAS) } }) };
      if (nombre === 'Formas de Pago Vistas') return { all: () => (o.vistas || []).map(json => ({ json })) };
      if (nombre === 'Saldo del Cliente') return { first: () => ({ json: o.saldo || {} }) };
      if (nombre === 'Corte del Cobrador') return { first: () => ({ json: o.corte || {} }) };
      if (nombre === 'Filas de Cobros') return { all: () => (o.filasCobros || [{}]).map(json => ({ json })) };
      if (nombre === 'Leer Pago') { if (!o.foto) throw new Error('el nodo Leer Pago no corrio'); return { first: () => ({ json: { content: JSON.stringify(o.foto) } }) }; }
      if (nombre === 'Fila Borrada') return { all: () => (o.filaBorrada ? [o.filaBorrada] : [{}]).map(json => ({ json })) };
      if (nombre === 'Rastro en Bancos') return { all: () => (o.rastro || [{}]).map(json => ({ json })) };
      if (nombre === 'Redis Leer Borrado') return { first: () => ({ json: { borrado: o.borrPend ? JSON.stringify(o.borrPend) : null } }) };
      if (nombre === 'Revisar Borrado') { if (!rbRes) rbRes = new Function('$', code('Revisar Borrado'))($); return { first: () => rbRes[0] }; }
      if (nombre === 'Cobro de lo Publicado') return { all: () => (o.vigPub || [{}]).map(json => ({ json })) };
      if (nombre === 'Hace Falta Publicar?') return { first: () => hfRes[0] };
      if (nombre === 'Descargar Foto' && o.fotoComp) return { first: () => ({ json: { base64: 'Q09NUA==', mimetype: 'image/jpeg' } }) };
      if (nombre === 'Descargar Foto') { if (!o.foto || o.sinFoto) throw new Error('el nodo Descargar Foto no corrio'); return { first: () => ({ json: { base64: 'QkFTRTY0', mimetype: 'image/jpeg' } }) }; }
      throw new Error('nodo inesperado: ' + nombre);
    };
    const hfRes = new Function('$', code('Hace Falta Publicar?'))($);
    const pasa = hfRes.length > 0;
    let codigo = code('Decidir Publicacion');
    // (el modo de la prueba no depende del modo con que se construyo el workflow: sin "modo", es ensayo)
    codigo = codigo.replace(/const MODO = '\w+'/, "const MODO = '" + (o.modo || 'ensayo') + "'");
    // (y los pedidos, con su propio interruptor: 10/12, "como en real pero en ensayo")
    if (o.pedidosModo) codigo = codigo.replace(/const PEDIDOS_MODO = '\w+'/, "const PEDIDOS_MODO = '" + o.pedidosModo + "'");
    const envios = pasa ? new Function('$', codigo)($).map(i => i.json) : [];
    return { fila, pasa, envios };
  } finally { Date.now = real; }
}
const REAL = { modo: 'real' };
const real = (texto, extra) => correr(texto, Object.assign({ modo: 'real' }, extra || {}));
const bancos = r => r.envios.filter(e => e.etapa === 'banco');
const sticker = r => r.envios.filter(e => e.tipo === 'sticker');
const clienteTxt = r => r.envios.filter(e => e.etapa === 'cliente' && e.tipo === 'texto');

console.log('=== 1) LOS EJEMPLOS DEL MANUAL (numeros inventados) ===');
{
  const casos = [
    ['Produbanco', ['Banco: PRODUBANCO', 'C.I: 1700000001', 'Código: 175588', 'Monto: 130$'], { banco: 'Produbanco', usd: 130, cod: ['175588'], ced: '1700000001' }],
    ['Pacífico', ['PACÍFICO', 'Monto: 100$', 'Código: 474927', 'Cedula: 0900000002', 'Teléfono: 0990000003'], { banco: 'Pacífico', usd: 100, cod: ['474927'], ced: '0900000002', tel: '0990000003' }],
    ['Pichincha', ['Pichincha', 'Código: 5478', 'Teléfono: 0990000004', 'Monto: $200'], { banco: 'Pichincha', usd: 200, cod: ['5478'], tel: '0990000004' }],
    ['Guayaquil', ['Banco: Guayaquil', 'C1: 2403', 'C2: 2790', 'Teléfono: +593 99 000 0005', 'Monto: 500'], { banco: 'Guayaquil', usd: 500, cod: ['2403', '2790'], tel: '593990000005' }],
    ['JEP', ['BANCO: Jep', 'Monto: $300', 'OTP: 796988', 'CI: 2100000006', 'Clave: 1111'], { banco: 'JEP', usd: 300, cod: ['796988'], ced: '2100000006', clave: '1111' }],
    ['Solidario', ['Banco: solidario', 'Monto: 100', 'Tlf: 0990000007', 'Cedula: 1700000008', 'Codigo: 874454'], { banco: 'Solidario', usd: 100, cod: ['874454'], ced: '1700000008', tel: '0990000007' }],
    ['Bolivariano', ['Banco Bolivariano', 'QuickPay', 'Monto: 380', 'Código: 068521', 'Celular: 0990000009', 'Cédula: 0900000010'], { banco: 'Bolivariano', usd: 380, cod: ['068521'], ced: '0900000010', tel: '0990000009' }],
    ['Guayaquil SIN etiquetas', ['Guayaquil', '0990000031', '2345', '6543', '500'], { banco: 'Guayaquil', usd: 500, cod: ['2345', '6543'], tel: '0990000031' }]
  ];
  for (const [etiqueta, lineas, esp] of casos) {
    const fila = entender(lineas.join(SALTO));
    const r = reg0(fila), d = r ? r.datos : {};
    const ok = r && r.tipo === 'rst' && r.banco === esp.banco && r.monto_usd === esp.usd && JSON.stringify(d.codigos) === JSON.stringify(esp.cod)
      && (!esp.ced || d.cedula === esp.ced) && (!esp.tel || d.telefono === esp.tel) && (!esp.clave || d.clave === esp.clave);
    chk(ok, etiqueta, ok ? '' : '-> ' + JSON.stringify(r && { tipo: r.tipo, banco: r.banco, usd: r.monto_usd, d }));
    const p = real(lineas.join(SALTO), etiqueta === 'JEP' ? { jep: CAJERO } : {});
    chk(p.pasa && bancos(p).length === 1 && p.envios.every(e => e.etapa !== 'cliente' || e.tipo === 'sticker'), '   ...y es un RST COMPLETO: se publica (no se le pide nada al cliente)', '-> ' + JSON.stringify(p.envios.map(e => e.etapa + ':' + (e.tipo === 'sticker' ? 'sticker' : String(e.texto).slice(0, 60)))));
  }
  const rct1 = reg0(entender(['Austro', '*Retira con tarjeta*', 'Monto 500$'].join(SALTO)));
  chk(rct1 && rct1.tipo === 'rct' && rct1.banco === 'Austro' && rct1.monto_usd === 500, 'RCT Austro (banco + monto)', '-> ' + JSON.stringify(rct1 && [rct1.tipo, rct1.banco, rct1.monto_usd]));
  const rct2 = reg0(entender(['⚠️⚠️ *PICHINCHA* ⚠️⚠️', '       👩🏻🦱Miser👩🏻🦱', '', '*Retira con tarjeta*', 'Monto 500$'].join(SALTO)));
  chk(rct2 && rct2.tipo === 'rct' && rct2.banco === 'Pichincha' && rct2.monto_usd === 500, 'RCT Pichincha con operadora asignada y emojis', '-> ' + JSON.stringify(rct2 && [rct2.tipo, rct2.banco, rct2.monto_usd]));
}

console.log('');
console.log('=== 2) QUE LE FALTA A CADA RST (se le pide al cliente) ===');
{
  const f = (lineas, extra) => { const p = real(lineas.join(SALTO), extra || {}); return { p, txt: (clienteTxt(p)[0] || {}).texto || '' }; };
  let x = f(['Pichincha', 'Código: 5478', 'Monto: $200']);
  chk(bancos(x.p).length === 0 && /Faltan estos datos para tu RST de Pichincha: el teléfono\./.test(x.txt), 'Pichincha sin teléfono: pide el teléfono y NO publica', '-> ' + x.txt);
  chk(/Envíalos de nuevo en un solo texto, por favor\.$/.test(x.txt) && clienteTxt(x.p)[0].citar === x.p.fila.mensaje_id, 'y le habla citando SU mensaje', '-> cita ' + (clienteTxt(x.p)[0] || {}).citar);
  x = f(['Guayaquil', 'C1: 2403', 'Teléfono: 0990000005', 'Monto: 500']);
  chk(/el código 2/.test(x.txt) && bancos(x.p).length === 0, 'Guayaquil con un solo codigo: pide el codigo 2', '-> ' + x.txt);
  x = f(['BANCO: Jep', 'Monto: $300', 'OTP: 796988', 'CI: 2100000006'], { jep: CAJERO });
  chk(/la clave de la tarjeta/.test(x.txt), 'JEP (con el cobrador en el cajero) sin la clave de la tarjeta: la pide', '-> ' + x.txt);
  x = f(['Pacífico', 'Monto: 100$', 'Código: 474927']);
  chk(/la cédula y el teléfono/.test(x.txt), 'Pacífico sin cedula ni telefono: pide los dos juntos', '-> ' + x.txt);
  x = f(['Produbanco', 'C.I: 1700000001', 'Código: 175588']);
  chk(/el monto/.test(x.txt), 'sin monto: pide el monto', '-> ' + x.txt);
  x = f(['Pichincha Tlf 0990000004 clave 5478 Monto 200$', 'Pichincha clave 6666 Monto 50$']);
  chk(bancos(x.p).length === 1 && /Faltan estos datos para tu RST de Pichincha: el teléfono/.test(x.txt) && sticker(x.p).length === 1, 'DOS RST en un mensaje (uno completo, uno no): publica el bueno y pide lo que falta del otro', '-> ' + bancos(x.p).length + ' publicado(s)');
  x = f(['Pichincha', 'Código: 5478', 'Código: 9999', 'Teléfono: 0990000004', 'Monto: $200']);
  chk(/cuál es el código/.test(x.txt) && bancos(x.p).length === 0, 'dos codigos en un banco que usa uno: NO adivina, pregunta cual es', '-> ' + x.txt);
  const rct = f(['Austro', '*Retira con tarjeta*']);
  chk(/retiro con tarjeta de Austro: el monto/.test(rct.txt), 'RCT sin monto: pide el monto', '-> ' + rct.txt);
  // Charla que NO es un pedido (casos reales de los grupos, sin datos personales): no se le pide nada a nadie
  for (const charla of ['rey que tanto demora en retirar los rst de guayaquil ?', 'El Pichincha está fallando la opción de RST intento nuevamente en un ratico.',
                        'ya se puede retirar con tarjeta en Pichincha?', 'Buenas, el rst de Pichincha sigue sin salir, ¿qué pasó?']) {
    const x = real(charla);
    const conSaludo = /^buenas/i.test(charla);      // (21/12) si saluda, solo se le devuelve el saludo
    chk(conSaludo ? (x.envios.length === 1 && x.envios[0].texto === 'Buenos días 👋') : x.envios.length === 0,
        'charla: "' + charla.slice(0, 58) + '" -> ' + (conSaludo ? 'solo el saludo' : 'no se contesta'), '-> ' + JSON.stringify(x.envios.map(e => String(e.texto).slice(0, 50))));
  }
  const plantilla = f(['Banco: Pichincha.', 'Tlf: 0990000004', 'Monto: 100 $.', 'Código:']);
  chk(/el código\./.test(plantilla.txt), 'la plantilla con un campo vacio ("Código:") si es un pedido: pide el codigo', '-> ' + plantilla.txt);
  const conPregunta = real(['Pichincha Tlf 0990000004 clave 5478 Monto 200$', 'ya salio?'].join(SALTO));
  chk(bancos(conPregunta).length === 1, 'un RST completo con "ya salio?" al final se publica igual', '-> ' + bancos(conPregunta).length);
}

console.log('');
console.log('=== 3) MODO ENSAYO: NADA sale a bancos ni a clientes (y en REAL, solo los grupos con publicar = true) ===');
{
  // 10/12: el workflow esta en REAL (Kelvin: 4 grupos); los grupos con publicar = false siguen exactamente como en ensayo
  chk(/const MODO = 'real'/.test(code('Decidir Publicacion')), 'el workflow esta en modo REAL (10/12)', '-> ' + (code('Decidir Publicacion').match(/const MODO = '(\w+)'/) || [])[1]);
  const enEnsayo = correr(['Pichincha', 'Código: 5478', 'Teléfono: 0990000004', 'Monto: $200'].join(SALTO), { modo: 'real', grupo: Object.assign({}, GRUPO, { publicar: false }) });
  chk(enEnsayo.envios.length >= 1 && enEnsayo.envios.every(e => e.jid === AVISOS) && /🧪 ENSAYO/.test(enEnsayo.envios[0].texto),
      'REAL + un grupo con publicar = false: solo la vista previa en avisos (nada al banco ni al cliente)', '-> ' + JSON.stringify(enEnsayo.envios.map(e => [e.etapa, e.jid])));
  chk(!correr(['Pichincha', 'Código: 5478', 'Teléfono: 0990000004', 'Monto: $200'].join(SALTO), { modo: 'real', grupo: Object.assign({}, GRUPO, { publicar: null }) }).envios.some(e => e.jid !== AVISOS),
      '...y sin el dato publicar (null): tampoco sale nada');
  const p = correr(['Pichincha', 'Código: 5478', 'Teléfono: 0990000004', 'Monto: $200'].join(SALTO));
  chk(p.envios.length === 1 && p.envios[0].jid === AVISOS, 'una sola vista previa, y va al grupo de AVISOS', '-> ' + p.envios.map(e => e.jid));
  const t = p.envios[0].texto;
  chk(/^🧪 ENSAYO — Cliente Prueba \(Cliente Prueba PEDIDOS JK\)/.test(t) && /iría a PICHINCHA:/.test(t), 'dice que es un ENSAYO y adonde iria', '-> ' + JSON.stringify(t.split(SALTO).slice(0, 3)));
  chk(/Código: ••5478|Código: ••••78|Código: ••78/.test(t) && !/5478/.test(t) && !/0990000004/.test(t), 'los codigos y telefonos salen TAPADOS (solo los 2 ultimos digitos)', '-> ' + (t.match(/Código: [^\n]*/) || [])[0]);
  chk(/sticker "RST Recibido"/.test(t), 'anota el sticker que le mandaria al cliente');
  chk(p.envios[0].estado_fila === 'ensayo', 'la fila queda en estado "ensayo"');
  chk(!p.envios.some(e => e.jid === GRUPO.grupo_jid || DEST_DE(e.jid)), 'no se escribe ni al grupo del cliente ni a ningun banco');
  const inc = correr(['Pichincha', 'Código: 5478', 'Monto: $200'].join(SALTO));
  chk(inc.envios.length === 1 && inc.envios[0].jid === AVISOS && /Faltan estos datos/.test(inc.envios[0].texto), 'un RST incompleto tambien se queda en el ensayo (se ve que le diria al cliente)');
  const sinMonto = correr(['Pichincha', 'Código: 5478', 'Teléfono: 0990000004', 'Monto: $200'].join(SALTO), { destinos: [] });
  chk(sinMonto.envios.length === 1 && /grupo todavía no cargado/.test(sinMonto.envios[0].texto), 'si el grupo todavia no esta en la tabla, la vista previa lo dice', '-> ' + (sinMonto.envios[0] || {}).texto.split(SALTO)[2]);
  const modoRealSinPermiso = correr(['Pichincha', 'Código: 5478', 'Teléfono: 0990000004', 'Monto: $200'].join(SALTO), { modo: 'real', grupo: Object.assign({}, GRUPO, { publicar: false }) });
  chk(modoRealSinPermiso.envios.length === 1 && modoRealSinPermiso.envios[0].jid === AVISOS && /ENSAYO/.test(modoRealSinPermiso.envios[0].texto), 'en modo real, un grupo con publicar=false SIGUE en ensayo');
  const sinCampo = correr(['Pichincha', 'Código: 5478', 'Teléfono: 0990000004', 'Monto: $200'].join(SALTO), { modo: 'real', grupo: (() => { const g = Object.assign({}, GRUPO); delete g.publicar; return g; })() });
  chk(sinCampo.envios.length === 1 && sinCampo.envios[0].jid === AVISOS, 'y si la columna publicar ni existe: ensayo (nunca real por descuido)');
}

console.log('');
console.log('=== 4) MODO REAL, EN HORARIO: directo al grupo del banco ===');
{
  const lin = ['Pichincha', 'Código: 5478', 'Teléfono: 0990000004', 'Monto: $200'];
  const p = real(lin.join(SALTO));
  chk(p.envios.length === 2 && p.envios[0].tipo === 'sticker' && p.envios[0].jid === GRUPO.grupo_jid && /sticker-rst-recibido\.webp$/.test(p.envios[0].sticker), 'primero el sticker "RST Recibido" al grupo del cliente', '-> ' + p.envios.map(e => e.tipo));
  const b = bancos(p)[0];
  chk(DEST_DE(b.jid) === 'PICHINCHA', 'luego el bloque al grupo PICHINCHA', '-> ' + DEST_DE(b.jid));
  chk(b.texto === ['CLIENTE PRUEBA', '', 'PICHINCHA', 'Monto: 200$', 'Código: 5478', 'Teléfono: 0990000004'].join(SALTO), 'con el formato EXACTO de Kelvin (10/12): NOMBRE, línea en blanco, sin paréntesis', '-> ' + JSON.stringify(b.texto));
  chk(p.envios.every(e => e.fila_id === 77 && e.estado_fila === 'publicado'), 'y la fila queda "publicado"');
  // Yolanda, 10/12: escribio "Tlf +593 99 000 0000" y al banco llego "593990000000": el cobrador lo necesita LOCAL
  for (const [tel, esperado] of [['Tlf +593 99 000 0004', '0990000004'], ['Teléfono: +593990000004', '0990000004'], ['Teléfono: 593 0990000004', '0990000004']]){
    const t = bancos(real(['Banco Pichincha', '5478', tel, 'Monto 200'].join(SALTO)))[0];
    chk(t && /\nTeléfono: (\d+)$/.test(t.texto) && t.texto.match(/\nTeléfono: (\d+)$/)[1] === esperado, 'el teléfono con +593 ("' + tel + '") llega LOCAL al banco: ' + esperado, '-> ' + JSON.stringify(t && t.texto));
  }
  chk(b.mapa && b.mapa.cliente_jid === GRUPO.grupo_jid && b.mapa.id_msg_cliente === p.fila.mensaje_id && b.mapa.banco === 'Pichincha', 'con el mapa para saber de quien es si el banco responde');
  chk(!/ENSAYO|COBRAR HOY/.test(b.texto), 'sin marcas de ensayo ni de "cobrar hoy"');
  const g = bancos(real(['Banco: Guayaquil', 'C1: 2403', 'C2: 2790', 'Teléfono: 0990000005', 'Monto: 500'].join(SALTO)))[0];
  chk(DEST_DE(g.jid) === 'GUAYAQUIL' && g.texto === ['CLIENTE PRUEBA', '', 'GUAYAQUIL', 'Monto: 500$', 'C1: 2403', 'C2: 2790', 'Teléfono: 0990000005'].join(SALTO), 'Guayaquil: grupo GUAYAQUIL, con C1 y C2', '-> ' + JSON.stringify(g.texto));
  const j = bancos(real(['BANCO: Jep', 'Monto: $300', 'OTP: 796988', 'CI: 2100000006', 'Clave: 1111'].join(SALTO), { jep: CAJERO }))[0];
  chk(DEST_DE(j.jid) === 'COOP JEP' && /Código: 796988/.test(j.texto) && /Clave: 1111/.test(j.texto) && /Cedula: 2100000006/.test(j.texto), 'JEP (con el cobrador en el cajero): grupo COOP JEP, con el codigo, la clave de la tarjeta y la cedula', '-> ' + DEST_DE(j.jid));
  const destinosPor = { Produbanco: ['Produbanco', 'C.I: 1700000001', 'Código: 175588', 'Monto: 130$'], 'Pacífico': ['PACÍFICO', 'Monto: 100$', 'Código: 474927', 'Cedula: 0900000002', 'Teléfono: 0990000003'],
                        Solidario: ['Banco: solidario', 'Monto: 100', 'Tlf: 0990000007', 'Cedula: 1700000008', 'Codigo: 874454'], Bolivariano: ['Banco Bolivariano', 'Monto: 380', 'Código: 068521', 'Celular: 0990000009', 'Cédula: 0900000010'] };
  const esperados = { Produbanco: 'PRODUBANCO', 'Pacífico': 'PACIFICO', Solidario: 'SOLIDARIO', Bolivariano: 'BOLIVARIANO' };
  for (const [banco, l] of Object.entries(destinosPor)) { const x = bancos(real(l.join(SALTO)))[0]; chk(x && DEST_DE(x.jid) === esperados[banco], banco + ' va a su propio grupo (' + esperados[banco] + ')', '-> ' + (x && DEST_DE(x.jid))); }
  const rct = bancos(real(['Austro', '*Retira con tarjeta*', 'Monto 500$'].join(SALTO)))[0];
  chk(rct && DEST_DE(rct.jid) === 'AUSTRO' && rct.texto === ['CLIENTE PRUEBA', '', 'AUSTRO', 'Retira con tarjeta', 'Monto: 500$'].join(SALTO), 'RCT: al grupo del banco, con "Retira con tarjeta"', '-> ' + JSON.stringify(rct && rct.texto));
  // Kelvin, 10/12: "se necesita saber que tarjeta es la que se va a retirar" (RCT real de Julio con "LUIS" entre emojis)
  const rctLuis = bancos(real(['⚠️⚠️ PICHINCHA ⚠️⚠️', '        🙎🏽‍♂️🙎🏽‍♂️ LUIS 🙎🏽‍♂️🙎🏽‍♂️', '', 'Retira con tarjeta', '', 'Monto 500$'].join(SALTO)))[0];
  chk(rctLuis && DEST_DE(rctLuis.jid) === 'PICHINCHA' && rctLuis.texto === ['CLIENTE PRUEBA', '', 'PICHINCHA', 'LUIS', 'Retira con tarjeta', 'Monto: 500$'].join(SALTO),
      'RCT con la tarjeta "LUIS": el nombre va debajo del banco (formato de Kelvin)', '-> ' + JSON.stringify(rctLuis && rctLuis.texto));
  const rstMiser = bancos(real(['*pichincha*', 'Miser', '', 'monto  500$', 'C1: 3289', '099 000 0004'].join(SALTO)))[0];
  chk(rstMiser && !/Miser/.test(rstMiser.texto), 'en un RST el nombre ("Miser") NO va: el formato de Kelvin para el RST no lo lleva', '-> ' + JSON.stringify(rstMiser && rstMiser.texto));
  const por2 = real(['Pichincha Tlf 0990000004 clave 5478 Monto 200$', 'Guayaquil Tlf 0990000005 C1: 2403 C2: 2790 Monto 500$'].join(SALTO));
  chk(bancos(por2).length === 2 && sticker(por2).length === 1 && new Set(bancos(por2).map(e => DEST_DE(e.jid))).size === 2, 'dos retiros de bancos distintos en un mensaje: cada uno a su grupo y UN solo sticker', '-> ' + bancos(por2).map(e => DEST_DE(e.jid)));
}

console.log('');
console.log('=== 5) FUERA DE HORARIO: COBRAR MAÑANA (y "cobrar hoy" para los que se vencen el mismo dia) ===');
{
  const una = (banco) => ({ Pichincha: ['Pichincha', 'Código: 5478', 'Teléfono: 0990000004', 'Monto: $200'], Guayaquil: ['Banco: Guayaquil', 'C1: 2403', 'C2: 2790', 'Teléfono: 0990000005', 'Monto: 500'],
    Produbanco: ['Produbanco', 'C.I: 1700000001', 'Código: 175588', 'Monto: 130$'], 'Pacífico': ['PACÍFICO', 'Monto: 100$', 'Código: 474927', 'Cedula: 0900000002', 'Teléfono: 0990000003'],
    Bolivariano: ['Banco Bolivariano', 'Monto: 380', 'Código: 068521', 'Celular: 0990000009', 'Cédula: 0900000010'], Solidario: ['Banco: solidario', 'Monto: 100', 'Tlf: 0990000007', 'Cedula: 1700000008', 'Codigo: 874454'],
    JEP: ['BANCO: Jep', 'Monto: $300', 'OTP: 796988', 'CI: 2100000006', 'Clave: 1111'] })[banco].join(SALTO);
  for (const banco of ['Pichincha', 'Pacífico', 'Bolivariano', 'Solidario']) {
    const x = real(una(banco), { hora: CERRADO }), b = bancos(x)[0];
    chk(b && DEST_DE(b.jid) === 'COBRAR MAÑANA' && /⚠️ COBRAR HOY para que no se venza$/.test(b.texto) && x.envios[0].estado_fila === 'cobrar_hoy', banco + ' de noche: COBRAR MAÑANA con "cobrar hoy" (se vence el mismo dia)', '-> ' + (b && DEST_DE(b.jid)) + ' / ' + (x.envios[0] || {}).estado_fila);
  }
  for (const banco of ['Guayaquil', 'Produbanco']) {
    const x = real(una(banco), { hora: CERRADO }), b = bancos(x)[0];
    chk(b && DEST_DE(b.jid) === 'COBRAR MAÑANA' && !/COBRAR HOY/.test(b.texto) && x.envios[0].estado_fila === 'en_cobrar_manana', banco + ' de noche: COBRAR MAÑANA SIN aviso (dura 24 h; el bot lo pasa al abrir)', '-> ' + (b && DEST_DE(b.jid)) + ' / ' + (x.envios[0] || {}).estado_fila);
  }
  const dom = bancos(real(una('Pichincha'), { hora: DOMINGO_TARDE }))[0];
  chk(dom && DEST_DE(dom.jid) === 'COBRAR MAÑANA', 'el domingo despues de las 3 pm tambien es fuera de horario', '-> ' + (dom && DEST_DE(dom.jid)));
  // Kelvin, 10/12: los RST/RCT van a SU banco hasta las 6:30 pm (lunes a sabado); despues, COBRAR MAÑANA como siempre
  for (const [h, banco, esperado, txt] of [['2026-11-24T23:15:00Z', 'Pichincha', 'PICHINCHA', 'martes 6:15 pm'], ['2026-11-24T23:29:00Z', 'Guayaquil', 'GUAYAQUIL', 'martes 6:29 pm'],
                                           ['2026-11-24T23:31:00Z', 'Pichincha', 'COBRAR MAÑANA', 'martes 6:31 pm'], ['2026-11-24T22:59:00Z', 'Pichincha', 'PICHINCHA', 'martes 5:59 pm']]){
    const b = bancos(real(una(banco), { hora: h }))[0];
    chk(b && DEST_DE(b.jid) === esperado && (esperado !== 'COBRAR MAÑANA' ? !/COBRAR HOY/.test(b.texto) : true), txt + ': un RST de ' + banco + ' va a ' + esperado, '-> ' + (b && DEST_DE(b.jid)));
  }
  // Kelvin, 20/12: el horario del mayor es el mismo del detal; el domingo tambien va al banco hasta las 2:30 pm
  const domExtra = bancos(real(una('Pichincha'), { hora: '2026-11-29T19:15:00Z' }))[0];   // domingo 2:15 pm
  chk(domExtra && DEST_DE(domExtra.jid) === 'PICHINCHA', 'el domingo 2:15 pm va a su banco (cierra 2:30 pm, igual que el detal)', '-> ' + (domExtra && DEST_DE(domExtra.jid)));
  const domTarde = bancos(real(una('Pichincha'), { hora: '2026-11-29T20:01:00Z' }))[0];   // domingo 3:01 pm
  chk(domTarde && DEST_DE(domTarde.jid) === 'COBRAR MAÑANA', 'el domingo 3:01 pm -> COBRAR MAÑANA', '-> ' + (domTarde && DEST_DE(domTarde.jid)));
  const sinCobrar = real(una('Pichincha'), { hora: CERRADO, destinos: DESTINOS.filter(d => d.nombre !== 'COBRAR MAÑANA') });
  chk(bancos(sinCobrar).length === 0 && sinCobrar.envios.some(e => e.jid === AVISOS && /NO se publicó \(no encuentro el grupo COBRAR MAÑANA\)/.test(e.texto)), 'si COBRAR MAÑANA no esta en la tabla: NO publica y avisa en avisos', '-> ' + sinCobrar.envios.map(e => e.etapa));
  const mezcla = real(['Pichincha Tlf 0990000004 clave 5478 Monto 200$', 'Guayaquil Tlf 0990000005 C1: 2403 C2: 2790 Monto 500$'].join(SALTO), { hora: CERRADO });
  chk(bancos(mezcla).length === 2 && mezcla.envios.every(e => e.estado_fila === 'en_cobrar_manana') && /COBRAR HOY/.test(bancos(mezcla).find(e => /PICHINCHA/.test(e.texto)).texto) && !/COBRAR HOY/.test(bancos(mezcla).find(e => /GUAYAQUIL/.test(e.texto)).texto),
      'un mensaje con Pichincha (cobrar hoy) y Guayaquil (24 h): la fila queda "en_cobrar_manana" para que el de Guayaquil se pase al abrir', '-> ' + mezcla.envios.map(e => e.estado_fila));
  const sticker1 = sticker(real(una('Pichincha'), { hora: CERRADO }));
  chk(sticker1.length === 1 && sticker1[0].jid === GRUPO.grupo_jid, 'al cliente se le manda el mismo sticker de recibido');
}

console.log('');
console.log('=== 6) BANCO SIN GRUPO, FOTOS Y LO QUE NO DEBE HACER NADA ===');
{
  const mach = real(['Banco Machala', 'Código: 5478', 'Teléfono: 0990000004', 'Monto: $200'].join(SALTO));
  chk(bancos(mach).length === 0 && mach.envios.every(e => e.etapa !== 'banco'), 'un banco sin grupo (Machala, 23 de Julio...) no se publica en ninguna parte', '-> ' + mach.envios.map(e => e.etapa));
  const sinBanco = real(['Pichincha', 'Código: 5478', 'Teléfono: 0990000004', 'Monto: $200'].join(SALTO), { destinos: DESTINOS.filter(d => d.nombre !== 'PICHINCHA') });
  chk(bancos(sinBanco).length === 0 && sinBanco.envios.some(e => e.jid === AVISOS && /NO se publicó \(no encuentro el grupo PICHINCHA\)/.test(e.texto)) && sticker(sinBanco).length === 0, 'si el grupo del banco no esta en la tabla: avisa en avisos, sin sticker al cliente', '-> ' + sinBanco.envios.map(e => e.etapa));
  const fotoRst = real(['Pichincha', 'Código: 5478', 'Teléfono: 0990000004', 'Monto: $200'].join(SALTO), { extra: { imagen: true } });
  chk(fotoRst.fila.tipo === 'captura' && fotoRst.fila.datos.es_foto === true && bancos(fotoRst).length === 1, 'foto con el RST COMPLETO escrito en el pie: se publica el texto del pie', '-> ' + fotoRst.fila.tipo + ' ' + bancos(fotoRst).length);
  const fotoIncompleta = real('retiro sin tarjeta Pichincha', { extra: { imagen: true } });
  chk(fotoIncompleta.fila.datos.pide_texto === true && clienteTxt(fotoIncompleta)[0] && clienteTxt(fotoIncompleta)[0].texto === 'Para procesar su RST, por favor envíelo todo escrito en un solo mensaje, con el nombre del banco. No se aceptan fotos.' && bancos(fotoIncompleta).length === 0, 'foto con un pie que habla de un retiro pero sin datos: se le pide el RST todo escrito (Kelvin, 04/12 y 20/12)', '-> ' + JSON.stringify((clienteTxt(fotoIncompleta)[0] || {}).texto));
  // (desde el 27/11 la foto SI pasa el filtro: se lee con IA para el saldo; pero nunca publica nada ni le escribe al cliente)
  chk(!correr('', { modo: 'real', extra: { imagen: true } }).envios.length, 'una foto sin pie (captura de un pago): no publica ni contesta nada');
  chk(!correr('Pago de la cuenta 01020000000000012345 $50', { modo: 'real', extra: { imagen: true } }).envios.length, 'una captura de pago con pie normal: no publica ni contesta nada');
  chk(!correr('Pichincha Código: 5478 Teléfono: 0990000004 Monto: $200', { modo: 'real', extra: { fromMe: true, numero: '' } }).pasa, 'lo que escribe KELVIN en un grupo de cliente no publica nada');
  chk(!correr('Pichincha Código: 5478 Teléfono: 0990000004 Monto: $200', { modo: 'real', extra: { numero: '593990000003' } }).pasa, 'ni lo que escribe la OPERADORA');
  chk(!correr('Pichincha Código: 5478 Teléfono: 0990000004 Monto: $200', { modo: 'real', extra: { numero: '593990000077' } }).pasa, 'ni un desconocido del grupo');
  chk(correr('Pichincha Código: 5478 Teléfono: 0990000004 Monto: $200', { modo: 'real', extra: { numero: '593990000002' } }).pasa, 'el operador extra del cliente SI cuenta como el cliente');
  { const q = correr('Hola buenos dias, hay Bs hoy?', { modo: 'real' });
    chk(q.envios.length === 1 && q.envios[0].texto === 'Buenos días 👋' && bancos(q).length === 0, 'una pregunta cualquiera: nada (solo se le devuelve el saludo, 21/12)', '-> ' + JSON.stringify(q.envios.map(e => e.texto))); }
  // Un beneficiario (pedido a un pais) SI pasa desde el 26/11, pero SOLO como vista previa en avisos (seccion 18).
  const ben = correr('Banco Venezuela 01020518230000072054 Ana Prueba 11111111 $40', { modo: 'real' });
  chk(ben.pasa && ben.envios.every(e => e.jid === AVISOS), 'un beneficiario (no es retiro): solo vista previa en avisos, nada a bancos ni al cliente', '-> ' + JSON.stringify(ben.envios.map(e => e.jid)));
  chk(!correr(['Pichincha', 'Código: 5478', 'Teléfono: 0990000004', 'Monto: $200'].join(SALTO), { modo: 'real', sinGuardar: true }).pasa, 'si la fila no se pudo guardar (mensaje repetido): NO se publica dos veces');
  const propio = new Function('$input', code('Entender Mensaje'))({ first: () => ({ json: { grupo: BANCO_GRUPO, data: evento('(Cliente Prueba' + SALTO + 'PICHINCHA' + SALTO + 'Monto: 200$)', { fromMe: true, id: '3EB0ABCDEF0123456789', numero: '' }) } }) });
  chk(propio.length === 0, 'lo que publica el propio bot (id 3EB0...) no se vuelve a registrar');
  const kelvin = entender('Pichincha Código: 5478 Teléfono: 0990000004 Monto: $200', { fromMe: true, id: 'A5ABCDEF', numero: '' }, BANCO_GRUPO);
  chk(!!kelvin && kelvin.autor_rol === 'kelvin', 'pero lo que Kelvin escribe a mano en un grupo de banco SI se sigue registrando');
}

console.log('');
console.log('=== 7) EL BANCO RESPONDE "VERIFICAR" O "SE DAÑÓ" A NUESTRA PUBLICACION ===');
{
  const PUB = { cliente_jid: GRUPO.grupo_jid, cliente_nombre: 'Cliente Prueba', id_msg_cliente: 'MSGCLIENTE1', banco: 'Pichincha', tipo: 'rst', fila_id: 55, destino: 'PICHINCHA' };
  const v = correr('Verificar datos', { modo: 'real', grupo: BANCO_GRUPO, pub: PUB, extra: { numero: '593990000003', cita: 'IDPUBLICADO1', id: 'OPE1' } });
  chk(v.pasa && v.envios.length === 2, '"Verificar datos" citando nuestra publicacion: dos mensajes', '-> ' + v.envios.length);
  const alBanco = v.envios.find(e => e.etapa === 'banco'), alCliente = v.envios.find(e => e.etapa === 'cliente');
  chk(alBanco && alBanco.jid === BANCO_GRUPO.grupo_jid && alBanco.texto === 'ok, procedo a mandar a verificar y corregir' && alBanco.citar === 'OPE1', 'al banco: "ok, procedo a mandar a verificar y corregir", citando lo que escribio', '-> ' + JSON.stringify(alBanco && alBanco.texto));
  chk(alCliente && alCliente.jid === GRUPO.grupo_jid && alCliente.texto === 'Por favor verifique, corrija y envíe nuevamente todos los datos en un solo texto.' && alCliente.citar === 'MSGCLIENTE1', 'al cliente, citando SU RST: que verifique, corrija y envie todo en un solo texto', '-> ' + JSON.stringify(alCliente && alCliente.citar));
  chk(v.envios.every(e => e.fila_id === 55 && e.estado_fila === 'verificar'), 'y la fila del RST original queda en "verificar"');
  const d = correr('Se dañó', { modo: 'real', grupo: BANCO_GRUPO, pub: PUB, extra: { cita: 'IDPUBLICADO1' } });
  chk(d.envios.length === 1 && d.envios[0].jid === GRUPO.grupo_jid && /su código se dañó \/ no pudo ser cobrado\. Por favor genere un nuevo código de retiro para poder saldar el saldo pendiente\.$/.test(d.envios[0].texto) && d.envios[0].estado_fila === 'danado', '"Se dañó": solo al cliente, pidiendole un codigo nuevo', '-> ' + d.envios.length);
  for (const t of ['Salió dañado', 'se daño', 'Corregir', 'por favor corrijan los datos']) chk(correr(t, { modo: 'real', grupo: BANCO_GRUPO, pub: PUB, extra: { cita: 'IDPUBLICADO1' } }).envios.length > 0, '"' + t + '" tambien se entiende');
  // (desde el 10/12, con el workflow en real, lo que paso el EQUIPO desde un grupo en ensayo muestra la vista previa en avisos)
  chk(correr('Verificar datos', { modo: 'real', grupo: BANCO_GRUPO, pub: null, extra: { cita: 'OTRO' } }).envios.every(e => e.jid === AVISOS), 'si lo citado NO es una publicacion nuestra (no esta en el mapa): no le escribe al banco ni al cliente (solo la vista previa)');
  chk(correr('Verificar datos', { modo: 'real', grupo: BANCO_GRUPO, pub: PUB }).envios.length === 0 && !correr('Verificar datos', { modo: 'real', grupo: BANCO_GRUPO, pub: PUB }).pasa, 'sin citar nada: no pasa nada');
  chk(correr('ok listo, ya cobre', { modo: 'real', grupo: BANCO_GRUPO, pub: PUB, extra: { cita: 'IDPUBLICADO1' } }).envios.length === 0, 'otra respuesta del banco ("ya cobre"): no pasa nada');
  chk(correr('Verificar datos', { modo: 'ensayo', grupo: BANCO_GRUPO, pub: PUB, extra: { cita: 'IDPUBLICADO1' } }).envios.length === 0, 'en modo ENSAYO nunca le contesta a nadie, aunque haya un mapa viejo');
  chk(!correr('Verificar datos', { modo: 'real', grupo: Object.assign({}, GRUPO), pub: PUB, extra: { cita: 'IDPUBLICADO1' } }).pasa, 'un "verificar" escrito en un grupo de CLIENTE no dispara nada');
}

console.log('');
console.log('=== 8) EL MAPA QUEDA GUARDADO (para poder contestar despues) ===');
{
  const acc = { mapa: { cliente_jid: GRUPO.grupo_jid, fila_id: 77 }, jid: 'X' };
  const armar = (respuestas, accs) => new Function('$input', '$', code('Armar Mapa'))({ all: () => respuestas.map(json => ({ json })) },
    () => ({ itemMatching: i => ({ json: accs[i] }) })).map(i => i.json);
  const ok = armar([{ key: { id: '3EB0NUEVO1' } }], [acc]);
  chk(ok.length === 1 && ok[0].clave === 'mayorPub:3EB0NUEVO1' && JSON.parse(ok[0].valor).fila_id === 77 && ok[0].ttl === 7 * 24 * 3600, 'de un envio al banco que salio bien se guarda mayorPub:<id del mensaje>', '-> ' + JSON.stringify(ok));
  chk(armar([{ error: { message: 'x' } }], [acc]).length === 0, 'si el envio fallo: no se guarda nada');
  chk(armar([{ key: { id: 'A' } }], [{ jid: 'X' }]).length === 0, 'un mensaje sin mapa (sticker, texto al cliente): no se guarda nada');
  const conPermiso = armar([{ key: { id: 'B1' } }], [{ jid: 'X', redisSet: [{ clave: 'jepPend:G1', valor: '{"estado":"esperando"}', ttl: 21600 }] }]);
  chk(conPermiso.length === 1 && conPermiso[0].clave === 'jepPend:G1' && conPermiso[0].ttl === 21600, 'el permiso de JEP (redisSet) se guarda con SU tiempo de vida', '-> ' + JSON.stringify(conPermiso));
  chk(armar([{ error: { message: 'x' } }], [{ jid: 'X', redisSet: [{ clave: 'jepPend:G1', valor: '{}', ttl: 60 }] }]).length === 0, 'y si el envio fallo, tampoco se guarda el permiso');
  const dosRespuestas = armar([{ key: { id: 'A1' } }, { key: { id: 'A2' } }], [acc, { mapa: { fila_id: 88 } }]);
  chk(dosRespuestas.length === 2 && dosRespuestas[1].clave === 'mayorPub:A2', 'con varios envios cada mapa va con su mensaje');
}

console.log('');
console.log('=== 9) LISTA BLANCA: SOLO SE ESCRIBE A DONDE DEBE ===');
{
  const permitido = (jid, extra) => jid === AVISOS || jid === GRUPO.grupo_jid || DESTINOS.some(d => d.grupo_jid === jid) || (extra || []).includes(jid);
  const muestras = [
    real(['Pichincha', 'Código: 5478', 'Teléfono: 0990000004', 'Monto: $200'].join(SALTO)), real(['Pichincha', 'Código: 5478', 'Teléfono: 0990000004', 'Monto: $200'].join(SALTO), { hora: CERRADO }),
    real(['Pichincha', 'Código: 5478', 'Monto: $200'].join(SALTO)), real(['Banco Machala', 'Código: 5478', 'Teléfono: 0990000004', 'Monto: $200'].join(SALTO)),
    real('retiro Pichincha', { extra: { imagen: true } }), correr(['Pichincha', 'Código: 5478', 'Teléfono: 0990000004', 'Monto: $200'].join(SALTO))
  ];
  const todos = muestras.flatMap(m => m.envios);
  chk(todos.length >= 8 && todos.every(e => permitido(e.jid)), 'en todos los casos probados, el destino es avisos, un grupo de la tabla o el grupo del propio cliente', '-> ' + [...new Set(todos.map(e => e.jid))].length + ' destinos distintos');
  const sinTabla = real(['Pichincha', 'Código: 5478', 'Teléfono: 0990000004', 'Monto: $200'].join(SALTO), { destinos: [] });
  chk(sinTabla.envios.every(e => e.jid === AVISOS), 'con la tabla de grupos vacia (o caida): lo unico que sale es un aviso', '-> ' + sinTabla.envios.map(e => e.jid));
  const falso = real(['Pichincha', 'Código: 5478', 'Teléfono: 0990000004', 'Monto: $200'].join(SALTO), { destinos: [{ grupo_jid: '999@g.us', nombre: 'OTRO GRUPO', tipo: 'destino' }] });
  chk(falso.envios.every(e => e.jid === AVISOS), 'un grupo cuyo nombre no es de un banco no recibe nada');
  const codigos = ['Decidir Publicacion', 'Hace Falta Publicar?', 'Armar Mapa', 'Entender Cobro', 'Vigilar Vencimiento', 'Armar Vigilancia'].map(c => code(c)).join(SALTO);
  chk(!/@g\.us'|@g\.us"|@s\.whatsapp\.net'/.test(codigos.replace(/\/\/.*$/gm, '').replace(/'120363413942097019@g\.us'/g, '')), 'ningun id de grupo escrito en el codigo (solo el de avisos, que ya era publico)');
  chk(nodo(wf, 'Enviar').credentials.httpHeaderAuth.name === 'Evolution apikey Kelvin 0380' && !/apikey/i.test(JSON.stringify(nodo(wf, 'Enviar').parameters.headerParameters)), 'la llave de Evolution va en la credencial, no escrita en el nodo');
}

console.log('');
console.log('=== 10) EL HORARIO ES EL MISMO DEL BOT DEL DETAL ===');
{
  // (se comparan las instrucciones: sin los saltos de linea de Windows ni el comentario al final de una linea)
  const sacar = js => { js = js.replace(/\r\n/g, '\n'); const i = js.indexOf('// ===== HORARIO DE ATENCION'); const f = js.indexOf('\n}\n', js.indexOf('function horarioDe'));
    return js.slice(i, f + 3).split('\n').map(l => /^\s*\/\//.test(l) ? l : l.replace(/;\s*\/\/.*$/, ';')).join('\n'); };
  const botIa = JSON.parse(readFileSync('workflow_ia_atencion.json', 'utf8').replace(/^﻿/, ''));
  const delBot = sacar(nodo(botIa, 'Revisar Operacion').parameters.jsCode), delMayor = sacar(code('Decidir Publicacion'));
  chk(delBot.length > 500 && delBot === delMayor, 'el bloque de horario es identico al de "Revisar Operacion" del bot', '-> ' + delBot.length + ' / ' + delMayor.length);
}

console.log('');
console.log('=== 11) EL WORKFLOW DE LA MAÑANA: pasa de COBRAR MAÑANA a su banco (solo Guayaquil y Produbanco) ===');
{
  const noche = JSON.parse(readFileSync('workflow_mayor_noche.json', 'utf8').replace(/^﻿/, ''));
  const codN = n => nodo(noche, n).parameters.jsCode;
  const ahoraMs = new Date('2026-11-25T14:05:00Z').getTime();       // miercoles 9:05 am en Ecuador
  const hace = horas => new Date(ahoraMs - horas * 3600000).toISOString();
  const fila = (id, nombre, banco, tipoRegistro, datosReg, horas) => ({ id, creado: hace(horas), cliente_nombre: nombre, grupo_jid: GRUPO.grupo_jid, mensaje_id: 'MSGCLI' + id, estado: 'en_cobrar_manana',
    datos: { registros: [Object.assign({ tipo: tipoRegistro || 'rst', banco, monto_usd: 130 }, { datos: datosReg })] } });
  const GUAYAQUIL = { codigos: ['2403', '2790'], telefono: '0990000005' }, PRODU = { codigos: ['175588'], cedula: '1700000001' };
  function armar(filas, opciones) {
    const o = opciones || {};
    const real = Date.now; Date.now = () => ahoraMs;
    try {
      const $ = nombre => {
        if (nombre === 'Leer Grupos Destino') return { all: () => (o.destinos || DESTINOS).map(json => ({ json })) };
        if (nombre === 'Leer RST en Espera') return { all: () => filas.map(json => ({ json })) };
        throw new Error('nodo inesperado: ' + nombre);
      };
      // (el modo de la prueba no depende del modo con que se construyo: por defecto real, como lo prueba esta seccion)
      let c = codN('Armar Envios').replace(/const MODO = '\w+'/, "const MODO = '" + (o.modo || 'real') + "'");
      return new Function('$', c)($).map(i => i.json);
    } finally { Date.now = real; }
  }
  const x = armar([fila(1, 'Cliente Prueba', 'Guayaquil', 'rst', GUAYAQUIL, 12), fila(2, 'Otro Cliente', 'Produbanco', 'rst', PRODU, 14)]);
  chk(x.length === 2 && DEST_DE(x[0].jid) === 'GUAYAQUIL' && DEST_DE(x[1].jid) === 'PRODUBANCO', 'los RST de Guayaquil y Produbanco van cada uno a su grupo', '-> ' + x.map(e => DEST_DE(e.jid)));
  chk(x[0].texto === ['CLIENTE PRUEBA', '', 'GUAYAQUIL', 'Monto: 130$', 'C1: 2403', 'C2: 2790', 'Teléfono: 0990000005'].join(SALTO), 'con el mismo bloque del manual (sin "cobrar hoy")', '-> ' + JSON.stringify(x[0].texto));
  chk(x.every(e => e.estado_fila === 'publicado' && e.mapa && e.mapa.cliente_jid === GRUPO.grupo_jid && e.mapa.id_msg_cliente.startsWith('MSGCLI')), 'quedan "publicado" y con el mapa para poder contestarle al cliente');
  chk(x[0].fila_id === 1 && x[1].fila_id === 2, 'cada envio sabe a que fila pertenece');
  chk(armar([fila(3, 'Cliente Prueba', 'Pichincha', 'rst', { codigos: ['5478'], telefono: '0990000004' }, 12)]).length === 1 && /sin_grupo|NO se pasó|no encuentro qué pasar/.test(armar([fila(3, 'Cliente Prueba', 'Pichincha', 'rst', { codigos: ['5478'], telefono: '0990000004' }, 12)])[0].texto) && armar([fila(3, 'Cliente Prueba', 'Pichincha', 'rst', { codigos: ['5478'], telefono: '0990000004' }, 12)])[0].jid === AVISOS,
      'un RST de Pichincha (se vence el mismo dia) NUNCA se pasa: solo un aviso si por error estaba en la lista');
  const viejo = armar([fila(4, 'Cliente Prueba', 'Guayaquil', 'rst', GUAYAQUIL, 40)]);
  chk(viejo.length === 1 && viejo[0].jid === AVISOS && viejo[0].estado_fila === 'vencido' && /más de 36 horas/.test(viejo[0].texto) && !viejo[0].mapa, 'un RST de mas de 36 horas ya esta vencido: NO se pasa, se avisa y queda "vencido"', '-> ' + viejo.map(e => e.estado_fila));
  const sinGrupo = armar([fila(5, 'Cliente Prueba', 'Guayaquil', 'rst', GUAYAQUIL, 10)], { destinos: DESTINOS.filter(d => d.nombre !== 'GUAYAQUIL') });
  chk(sinGrupo.length === 1 && sinGrupo[0].jid === AVISOS && /no encuentro el grupo GUAYAQUIL/.test(sinGrupo[0].texto), 'si falta el grupo del banco en la tabla: avisa en avisos', '-> ' + sinGrupo.map(e => e.jid));
  const incompleto = armar([fila(6, 'Cliente Prueba', 'Guayaquil', 'rst', { codigos: ['2403'] }, 10)]);
  chk(incompleto.length === 1 && incompleto[0].jid === AVISOS, 'un RST que quedo incompleto no se pasa: aviso');
  chk(armar([fila(1, 'Cliente Prueba', 'Guayaquil', 'rst', GUAYAQUIL, 12)], { modo: 'ensayo' }).length === 0, 'en modo ENSAYO no hace nada');
  chk(armar([]).length === 0 && armar([{ error: 'x' }, {}]).length === 0, 'sin filas esperando (o si Supabase fallo): no hace nada');
  chk(armar([fila(1, 'Cliente Prueba', 'Guayaquil', 'rst', GUAYAQUIL, 12)], { destinos: [] }).every(e => e.jid === AVISOS), 'con la tabla de grupos vacia: lo unico que sale es un aviso');
  const mixto = armar([Object.assign(fila(7, 'Cliente Prueba', 'Guayaquil', 'rst', GUAYAQUIL, 12), { datos: { registros: [
    { tipo: 'rst', banco: 'Pichincha', monto_usd: 100, datos: { codigos: ['5478'], telefono: '0990000004' } }, { tipo: 'rst', banco: 'Guayaquil', monto_usd: 130, datos: GUAYAQUIL }] } })]);
  chk(mixto.length === 1 && DEST_DE(mixto[0].jid) === 'GUAYAQUIL', 'una fila con Pichincha (cobrar hoy) y Guayaquil (24 h): solo se pasa el de Guayaquil', '-> ' + mixto.map(e => DEST_DE(e.jid)));
  const mapa = new Function('$input', '$', codN('Armar Mapa'))({ all: () => [{ json: { key: { id: '3EB0AAA1' } } }, { json: { error: { message: 'x' } } }] }, () => ({ itemMatching: i => ({ json: x[i] }) })).map(i => i.json);
  chk(mapa.length === 1 && mapa[0].clave === 'mayorPub:3EB0AAA1' && JSON.parse(mapa[0].valor).fila_id === 1, 'el mapa se guarda solo de lo que salio bien');
  const cron = nodo(noche, 'Cada Mañana').parameters.rule.interval.map(i => i.expression);
  chk(cron.length === 1 && cron[0] === '0 5,35 6-13 * * *', 'revisa cada media hora (la hora exacta la decide "Toca Abrir?", ver test_horario_eventual.mjs)', '-> ' + cron);
  const filtro = nodo(noche, 'Leer RST en Espera').parameters.filterString;
  chk(/estado=eq\.en_cobrar_manana/.test(filtro), 'solo lee lo que esta "en_cobrar_manana"', '-> ' + filtro);
  const envia = noche.nodes.filter(n => /httpRequest/.test(n.type)).map(n => n.name);
  // (21/12) ademas del banco: 'Leer Cobrar Mañana' solo LEE y 'Enviar en Cobrar Mañana' responde alla ("➡️ Pasado a X"); ninguno con ids escritos
  chk(JSON.stringify(envia.slice().sort()) === JSON.stringify(['Enviar Verificando', 'Enviar al Banco', 'Enviar en Cobrar Mañana', 'Leer Cobrar Mañana']) && /\$json\.jid/.test(nodo(noche, 'Enviar al Banco').parameters.jsonBody) && envia.every(e => !/@g\.us/.test(JSON.stringify(nodo(noche, e).parameters))), 'envia al banco y responde en COBRAR MAÑANA; los destinos salen de los datos (sin ids escritos)');
  const tiposN = [...new Set(noche.nodes.map(n => n.type.replace('n8n-nodes-base.', '')))].sort();
  chk(tiposN.every(t => ['stickyNote', 'scheduleTrigger', 'code', 'redis', 'supabase', 'httpRequest'].includes(t)), 'y ningun otro tipo de nodo', '-> ' + tiposN);
  const delMayor = code('Decidir Publicacion'), delNoche = codN('Armar Envios');
  const comun = js => js.slice(js.indexOf('// ===== COMUN'), js.indexOf('\nconst unir'));
  chk(comun(delMayor).length > 800 && comun(delMayor) === comun(delNoche), 'las reglas de los bancos son IDENTICAS en los dos workflows (un solo origen)');
}

console.log('');
console.log('=== 12) JEP: "te avisamos cuando el cobrador este en el cajero" (el codigo dura 15 minutos) ===');
{
  const JEP_GRUPO = { tipo: 'destino', nombre: 'COOP JEP', grupo_jid: ID('COOP JEP'), operadora_whatsapp: '593990000003' };
  const DATOS_JEP = ['BANCO: Jep', 'Monto: $300', 'OTP: 796988', 'CI: 2100000006', 'Clave: 1111'];
  const CLIENTE_TXT = 'Te avisamos cuando el cobrador esté en el cajero, para que realices el RST.';

  // A) el cliente manda los datos de JEP SIN que el cobrador este en el cajero: no se publica el codigo
  let x = real(DATOS_JEP.join(SALTO));
  const pedido = bancos(x)[0], alCli = clienteTxt(x)[0];
  chk(x.pasa && bancos(x).length === 1 && DEST_DE(pedido.jid) === 'COOP JEP' && /^🏧 Cobrador: ir a un cajero y avisar aquí, citando este mensaje, cuando estés para indicarle al cliente que haga el RST\./.test(pedido.texto) && /Cliente: Cliente Prueba\nMonto: 300\$$/.test(pedido.texto),
      'JEP sin permiso: al grupo de JEP va el PEDIDO al cobrador (cliente y monto)', '-> ' + JSON.stringify(pedido && pedido.texto));
  chk(!/796988|1111|2100000006/.test(JSON.stringify(x.envios)), '   ...y el codigo, la clave y la cedula NO se publican', '');
  chk(alCli && alCli.texto === CLIENTE_TXT && alCli.citar === x.fila.mensaje_id && sticker(x).length === 0, 'al cliente, citando su mensaje: "te avisamos cuando el cobrador este en el cajero..." (sin sticker)', '-> ' + JSON.stringify(alCli && alCli.texto));
  chk(pedido.mapa.jep === 'solicitud' && pedido.mapa.cliente_jid === GRUPO.grupo_jid && pedido.mapa.id_msg_cliente === x.fila.mensaje_id && pedido.redisSet && pedido.redisSet[0].clave === 'jepPend:' + GRUPO.grupo_jid
      && JSON.parse(pedido.redisSet[0].valor).estado === 'esperando' && pedido.redisSet[0].ttl === 6 * 3600 && pedido.vigila && pedido.vigila.banco === 'jep_pedido' && /Cliente Prueba · JEP 300\$/.test(pedido.vigila.resumen),
      'se anota el pedido (mapa) y que el cliente "esta esperando" (6 h); y se vigila: si el cobrador no contesta en 30 min, aviso');
  chk(x.envios.every(e => e.estado_fila === 'jep_esperando'), 'la fila queda "jep_esperando"');

  // B) sin datos: "quiero hacer un retiro por JEP"
  x = real('Buenas tardes, quiero hacer un retiro por JEP');
  chk(x.pasa && bancos(x).length === 1 && !/Monto/.test(bancos(x)[0].texto) && clienteTxt(x)[0].texto === 'Buenas tardes 👋 ' + CLIENTE_TXT, 'un pedido sin datos ("quiero hacer un retiro por JEP") tambien avisa al cobrador, sin monto (y le devuelve el saludo)', '-> ' + JSON.stringify(bancos(x)[0] && bancos(x)[0].texto));
  x = real('quiero un rst de JEP de 150');
  chk(bancos(x).length === 1 && /Monto: 150\$/.test(bancos(x)[0].texto), '"quiero un rst de JEP de 150": el monto va en el pedido', '-> ' + JSON.stringify(bancos(x)[0] && bancos(x)[0].texto));
  for (const charla of ['que tanto demora el rst de jep ?', 'JEP está fallando hoy', 'ayer hice un retiro por jep y salió bien']) {
    chk(real(charla).envios.length === 0, 'charla sobre JEP, no es un pedido: "' + charla + '"');
  }

  // C) ya se le pidio al cobrador: no se le pide dos veces
  x = real(DATOS_JEP.join(SALTO), { jep: { estado: 'esperando', id_msg_cliente: 'M0', fila_id: 70 } });
  chk(bancos(x).length === 0 && x.envios.length === 1 && x.envios[0].texto === 'Ya avisamos al cobrador. Te escribimos apenas esté en el cajero.', 'si ya esta esperando: "ya avisamos al cobrador", sin repetir el pedido', '-> ' + JSON.stringify(x.envios.map(e => e.texto)));

  // D) fuera de horario: no hay cobrador; el pedido sale al abrir (workflow de la mañana)
  x = real(DATOS_JEP.join(SALTO), { hora: CERRADO });
  chk(bancos(x).length === 0 && x.envios.length === 1 && /^Te avisamos cuando el cobrador esté en el cajero, mañana a partir de las 9:00 am, para que realices el RST\.$/.test(x.envios[0].texto), 'de noche: se le dice al cliente cuando (a partir de que hora), sin pedido todavia', '-> ' + JSON.stringify(x.envios.map(e => e.texto)));
  chk(x.envios[0].estado_fila === 'en_cobrar_manana' && x.envios[0].redisSet[0].ttl === 20 * 3600 && JSON.parse(x.envios[0].redisSet[0].valor).estado === 'esperando', 'y la fila queda "en_cobrar_manana" para que el workflow de la mañana lo pida al abrir');

  // E) el cobrador contesta nuestro pedido: "listo, ya estoy aca"
  const SOLICITUD = { cliente_jid: GRUPO.grupo_jid, cliente_nombre: 'Cliente Prueba', id_msg_cliente: 'MSGCLIENTE1', banco: 'JEP', tipo: 'rst', fila_id: 55, destino: 'COOP JEP', jep: 'solicitud' };
  for (const frase of ['listo, ya estoy acá', 'llegué', 'Ya estoy aqui, pide el rst', 'listo']) {
    const l = correr(frase, { modo: 'real', grupo: JEP_GRUPO, pub: SOLICITUD, extra: { cita: 'IDPEDIDO1', id: 'COB1', numero: '593990000088' } });
    const cli = l.envios.find(e => e.etapa === 'cliente'), grp = l.envios.find(e => e.etapa === 'banco');
    chk(l.pasa && l.envios.length === 2 && cli && cli.jid === GRUPO.grupo_jid && cli.citar === 'MSGCLIENTE1' && cli.texto === 'El cobrador ya está en el cajero. Realiza tu RST ahora y envíame todos los datos en un solo texto.'
        && grp && grp.jid === JEP_GRUPO.grupo_jid && grp.texto === 'ok, ya le aviso al cliente' && grp.citar === 'COB1', '"' + frase + '": le avisa al cliente (citando SU mensaje) y confirma en el grupo', '-> ' + l.envios.length);
    if (frase === 'listo, ya estoy acá') chk(JSON.parse(cli.redisSet[0].valor).estado === 'en_cajero' && cli.redisSet[0].clave === 'jepPend:' + GRUPO.grupo_jid && cli.redisSet[0].ttl === 1800 && l.envios.every(e => e.fila_id === 55 && e.estado_fila === 'jep_en_cajero'), '   ...y el permiso queda "en_cajero" por 30 minutos');
  }
  for (const frase of ['no hay cajero disponible', 'todavia no llego', 'sin efectivo']) chk(correr(frase, { modo: 'real', grupo: JEP_GRUPO, pub: SOLICITUD, extra: { cita: 'IDPEDIDO1' } }).envios.length === 0, '"' + frase + '" no es "ya llegue": no se le avisa al cliente');
  chk(correr('listo', { modo: 'real', grupo: JEP_GRUPO, pub: null, extra: { cita: 'OTRO' } }).envios.length === 0, '"listo" citando algo que NO es nuestro pedido: no pasa nada');
  chk(!correr('listo, ya estoy acá', { modo: 'real', grupo: JEP_GRUPO, pub: SOLICITUD }).pasa, '"listo" sin citar nada: no pasa nada');
  chk(correr('listo, ya estoy acá', { modo: 'real', grupo: BANCO_GRUPO, pub: SOLICITUD, extra: { cita: 'IDPEDIDO1' } }).envios.length === 0 || !correr('listo, ya estoy acá', { modo: 'real', grupo: BANCO_GRUPO, pub: SOLICITUD, extra: { cita: 'IDPEDIDO1' } }).pasa, 'el "listo" solo cuenta en el grupo de JEP (no en el de Pichincha)');
  chk(correr('listo, ya estoy acá', { modo: 'ensayo', grupo: JEP_GRUPO, pub: SOLICITUD, extra: { cita: 'IDPEDIDO1' } }).envios.length === 0, 'en modo ENSAYO no le contesta a nadie');

  // F) con el permiso en_cajero el cliente manda el RST: se publica YA en JEP (aunque sea de noche) y se vigila
  x = real(DATOS_JEP.join(SALTO), { jep: CAJERO });
  const bj = bancos(x)[0];
  chk(bancos(x).length === 1 && DEST_DE(bj.jid) === 'COOP JEP' && /Código: 796988/.test(bj.texto) && /Clave: 1111/.test(bj.texto) && sticker(x).length === 1 && !/COBRAR HOY/.test(bj.texto), 'con el cobrador en el cajero: el RST completo se publica en COOP JEP + sticker "RST Recibido"', '-> ' + (bj && DEST_DE(bj.jid)));
  chk(bj.redisSet && bj.redisSet[0].clave === 'jepPend:' + GRUPO.grupo_jid && JSON.parse(bj.redisSet[0].valor).estado === 'usado' && bj.redisSet[0].ttl === 60, 'y el permiso se gasta (no sirve para un segundo RST)');
  chk(bj.vigila && bj.vigila.banco === 'jep' && bj.vigila.recibido === x.fila.fecha_mensaje && /JEP 300\$/.test(bj.vigila.resumen), 'y se vigila (alerta a los 5 minutos si nadie lo marca cobrado)', '-> ' + JSON.stringify(bj.vigila));
  x = real(DATOS_JEP.join(SALTO), { jep: CAJERO, hora: CERRADO });
  chk(bancos(x).length === 1 && DEST_DE(bancos(x)[0].jid) === 'COOP JEP', 'aunque el reloj diga "cerrado": el cobrador ya esta en el cajero, va directo a COOP JEP (no a COBRAR MAÑANA)', '-> ' + DEST_DE((bancos(x)[0] || {}).jid));
  x = real(['BANCO: Jep', 'Monto: $300', 'OTP: 796988'].join(SALTO), { jep: CAJERO });
  chk(bancos(x).length === 0 && /la cédula y la clave de la tarjeta/.test((clienteTxt(x)[0] || {}).texto || ''), 'con el cobrador en el cajero pero datos incompletos: se piden los que faltan (no se vuelve a llamar al cobrador)', '-> ' + (clienteTxt(x)[0] || {}).texto);

  // G) ENSAYO y lo que NO cambia
  x = correr(DATOS_JEP.join(SALTO));
  chk(x.envios.length === 1 && x.envios[0].jid === AVISOS && /iría a COOP JEP:\n🏧 Cobrador/.test(x.envios[0].texto) && /Te avisamos cuando el cobrador esté en el cajero/.test(x.envios[0].texto) && !/796988/.test(x.envios[0].texto), 'ENSAYO: una sola vista previa en avisos (pedido al cobrador + aviso al cliente)', '-> ' + JSON.stringify(x.envios.map(e => e.jid)));
  x = real(['JEP', '*Retira con tarjeta*', 'Monto 200$'].join(SALTO));
  chk(bancos(x).length === 1 && /Retira con tarjeta/.test(bancos(x)[0].texto) && !/Cobrador/.test(bancos(x)[0].texto), 'un RCT de JEP (retiro con tarjeta) NO pasa por el cajero: va normal', '-> ' + JSON.stringify(bancos(x).map(e => e.texto)));
  x = real(DATOS_JEP.join(SALTO), { destinos: DESTINOS.filter(d => d.nombre !== 'COOP JEP') });
  chk(bancos(x).length === 0 && x.envios.some(e => e.jid === AVISOS && /no encuentro el grupo COOP JEP/.test(e.texto)) && clienteTxt(x).length === 0, 'si el grupo de JEP no esta en la tabla: avisa en avisos y NO le dice al cliente que espere', '-> ' + x.envios.map(e => e.etapa));
  const dos = real(['Pichincha Tlf 0990000004 clave 5478 Monto 200$', 'Jep monto 100 rst'].join(SALTO));
  chk(bancos(dos).length === 2 && bancos(dos).some(e => DEST_DE(e.jid) === 'PICHINCHA' && /Código: 5478/.test(e.texto)) && bancos(dos).some(e => DEST_DE(e.jid) === 'COOP JEP' && /Cobrador/.test(e.texto)), 'un mensaje con Pichincha y JEP: Pichincha se publica y JEP espera al cobrador', '-> ' + bancos(dos).map(e => DEST_DE(e.jid)));
}

console.log('');
console.log('=== 13) ALERTAS: lo que el bot deja anotado al publicar (vigila) ===');
{
  const lin = ['Pichincha', 'Código: 5478', 'Teléfono: 0990000004', 'Monto: $200'];
  let b = bancos(real(lin.join(SALTO)))[0];
  chk(b.vigila && b.vigila.banco === 'pichincha' && b.vigila.recibido && /Cliente Prueba · PICHINCHA 200\$/.test(b.vigila.resumen), 'un RST publicado en el grupo de su banco se anota para vigilarlo', '-> ' + JSON.stringify(b.vigila));
  b = bancos(real(lin.join(SALTO), { hora: CERRADO }))[0];
  chk(!b.vigila, 'uno que se quedo en COBRAR MAÑANA todavia NO (el reloj del banco se mira cuando llegue a su grupo)');
  b = bancos(real(['Austro', '*Retira con tarjeta*', 'Monto 500$'].join(SALTO)))[0];
  chk(b.vigila && b.vigila.sinAlerta === true && /AUSTRO RCT 500\$/.test(b.vigila.resumen), 'un RCT (retiro con tarjeta) entra a caja/corte con sinAlerta=true (no dispara alerta de vencimiento)', '-> ' + JSON.stringify(b.vigila));
}

console.log('');
console.log('=== 14) LARGO EXACTO DE LOS CODIGOS (seccion 9 del manual) ===');
{
  const RST = (banco, ...lineas) => [banco].concat(lineas).join(SALTO);
  const res = (texto, extra) => { const p = real(texto, extra); return { p, txt: (clienteTxt(p)[0] || {}).texto || '' }; };
  const REVISA = (b, que) => 'Revisa tu RST de ' + b + ': ' + que + '. Corrígelo y envíalo de nuevo con todos los datos en un solo texto, por favor.';
  let x = res(RST('Pichincha', 'Código: 54781', 'Teléfono: 0990000004', 'Monto: $200'));
  chk(bancos(x.p).length === 0 && x.txt === REVISA('Pichincha', 'el código debe tener 4 dígitos'), 'Pichincha con un codigo de 5 digitos: NO se publica, se le dice que debe tener 4', '-> ' + x.txt);
  chk(x.p.envios.every(e => e.estado_fila === 'falta_datos') && clienteTxt(x.p)[0].citar === x.p.fila.mensaje_id, '   ...citando SU mensaje, y la fila queda "falta_datos"');
  x = res(RST('Pichincha', 'Código: 5478', 'Teléfono: 0990000004', 'Monto: $200'));
  chk(bancos(x.p).length === 1 && clienteTxt(x.p).length === 0, 'Pichincha con 4 digitos: se publica');
  x = res(RST('Produbanco', 'C.I: 1700000001', 'Código: 17558', 'Monto: 130$'));
  chk(bancos(x.p).length === 0 && x.txt === REVISA('Produbanco', 'el código debe tener 6 dígitos'), 'Produbanco con 5 digitos: debe tener 6', '-> ' + x.txt);
  x = res(RST('PACÍFICO', 'Monto: 100$', 'Código: 4749271', 'Cedula: 0900000002', 'Teléfono: 0990000003'));
  chk(bancos(x.p).length === 0 && x.txt === REVISA('Pacífico', 'el código debe tener 6 dígitos'), 'Pacifico con 7 digitos: debe tener 6', '-> ' + x.txt);
  x = res(RST('Banco: solidario', 'Monto: 100', 'Tlf: 0990000007', 'Cedula: 1700000008', 'Codigo: 87445'));
  chk(bancos(x.p).length === 0 && x.txt === REVISA('Solidario', 'el código debe tener 6 dígitos'), 'Solidario con 5 digitos: debe tener 6', '-> ' + x.txt);
  for (const c of ['068521', '57913864']) {
    x = res(RST('Banco Bolivariano', 'Monto: 380', 'Código: ' + c, 'Celular: 0990000009', 'Cédula: 0900000010'));
    chk(bancos(x.p).length === 1, 'Bolivariano con ' + c.length + ' digitos: se publica (6 u 8 son validos)');
  }
  x = res(RST('Banco Bolivariano', 'Monto: 380', 'Código: 0685211', 'Celular: 0990000009', 'Cédula: 0900000010'));
  chk(bancos(x.p).length === 0 && x.txt === REVISA('Bolivariano', 'el código debe tener 6 u 8 dígitos'), 'Bolivariano con 7 digitos: NO (solo 6 u 8)', '-> ' + x.txt);
  x = res(RST('Banco: Guayaquil', 'C1: 24031', 'C2: 2790', 'Teléfono: 0990000005', 'Monto: 500'));
  chk(bancos(x.p).length === 0 && x.txt === REVISA('Guayaquil', 'el código 1 debe tener 4 dígitos'), 'Guayaquil con el codigo 1 de 5 digitos: debe tener 4', '-> ' + x.txt);
  x = res(RST('Banco: Guayaquil', 'C1: 2403', 'C2: 279', 'Teléfono: 0990000005', 'Monto: 500'));
  chk(bancos(x.p).length === 0 && x.txt === REVISA('Guayaquil', 'el código 2 debe tener 4 dígitos'), 'Guayaquil con el codigo 2 de 3 digitos: debe tener 4', '-> ' + x.txt);
  x = res(RST('BANCO: Jep', 'Monto: $300', 'OTP: 796988', 'CI: 2100000006', 'Clave: 123'), { jep: CAJERO });
  chk(bancos(x.p).length === 0 && x.txt === REVISA('JEP', 'la clave de la tarjeta debe tener 4 dígitos'), 'JEP con la clave de la tarjeta de 3 digitos: debe tener 4', '-> ' + x.txt);
  x = res(RST('BANCO: Jep', 'Monto: $300', 'OTP: 79698', 'CI: 2100000006', 'Clave: 1111'), { jep: CAJERO });
  chk(bancos(x.p).length === 0 && x.txt === REVISA('JEP', 'el código debe tener 6 dígitos'), 'JEP con el OTP de 5 digitos: debe tener 6', '-> ' + x.txt);
  x = res(RST('Pichincha', 'Código: 54781', 'Monto: $200'));
  chk(x.txt === 'Faltan estos datos para tu RST de Pichincha: el teléfono. Además, el código debe tener 4 dígitos. Envíalos de nuevo en un solo texto, por favor.', 'si falta algo Y el largo esta mal: se dicen las dos cosas en un solo mensaje', '-> ' + x.txt);
  x = res(['Pichincha Tlf 0990000004 clave 54781 Monto 200$', 'Guayaquil Tlf 0990000005 C1: 24031 C2: 27901 Monto 500$'].join(SALTO));
  chk(bancos(x.p).length === 0 && /^Revisa los códigos de tus retiros:\n• RST de Pichincha: el código debe tener 4 dígitos\n• RST de Guayaquil: el código 1 debe tener 4 dígitos y el código 2 debe tener 4 dígitos\nEnvíalos de nuevo/.test(x.txt), 'dos retiros con el largo mal en un mensaje: una sola lista', '-> ' + JSON.stringify(x.txt));
  x = res(RST('Austro', 'Código: 12345', 'Teléfono: 0990000004', 'Monto: $50'));
  chk(bancos(x.p).length === 1, 'un banco sin regla de largo (Austro, Internacional...): no se revisa, se publica');
  const rctAustro = res(['Austro', '*Retira con tarjeta*', 'Monto 500$'].join(SALTO));
  chk(bancos(rctAustro.p).length === 1, 'un RCT no tiene codigo: nada que revisar');
  const ens = correr(RST('Pichincha', 'Código: 54781', 'Teléfono: 0990000004', 'Monto: $200'));
  chk(ens.envios.length === 1 && ens.envios[0].jid === AVISOS && /Revisa tu RST de Pichincha: el código debe tener 4 dígitos/.test(ens.envios[0].texto), 'en ENSAYO tambien se ve en la vista previa');
}

console.log('');
console.log('=== 15) SOLIDARIO: la CLAVE TEMPORAL en vivo (seccion 9 del manual) ===');
{
  const SOL = DESTINOS.find(d => d.nombre === 'SOLIDARIO');
  const SOL_GRUPO = { tipo: 'destino', nombre: 'SOLIDARIO', grupo_jid: SOL.grupo_jid, operadora_whatsapp: '593990000003' };
  const SOL_PUB = { cliente_jid: GRUPO.grupo_jid, cliente_nombre: 'Cliente Prueba', id_msg_cliente: 'MSGCLIENTE1', banco: 'Solidario', tipo: 'rst', fila_id: 55, destino: 'SOLIDARIO' };
  const TEMP = { estado: 'pide_temporal', id_pub: 'IDPUB1', grupo_jid: SOL.grupo_jid, id_msg_cliente: 'MSGCLIENTE1', fila_id: 55, cliente_nombre: 'Cliente Prueba' };
  const SMS = 'B. Solidario te informa tu clave temporal para retiro de efectivo es 919180, recuerda que esta clave podra ser utilizada hasta 17:12';
  // 1) el cobrador (frente al cajero) cita nuestro RST y escribe "temporal"
  for (const frase of ['temporal', 'código temporal', 'segundo código', 'Segundo codigo por favor']) {
    const t = correr(frase, { modo: 'real', grupo: SOL_GRUPO, pub: SOL_PUB, extra: { cita: 'IDPUB1', id: 'COB1', numero: '593990000088' } });
    const alGrupo = t.envios.find(e => e.etapa === 'banco'), alCli = t.envios.find(e => e.etapa === 'cliente');
    chk(t.pasa && t.envios.length === 2 && alGrupo.jid === SOL.grupo_jid && alGrupo.texto === 'ok, se lo pido al cliente' && alGrupo.citar === 'COB1'
        && alCli.jid === GRUPO.grupo_jid && alCli.citar === 'MSGCLIENTE1' && alCli.texto === 'Por favor envíame de inmediato el código temporal que te acaba de llegar.', '"' + frase + '": se lo pide al cliente (citando SU RST) y confirma en el grupo', '-> ' + t.envios.length);
    if (frase === 'temporal') {
      const v = JSON.parse(alCli.redisSet[0].valor);
      chk(alCli.redisSet[0].clave === 'solPend:' + GRUPO.grupo_jid && v.estado === 'pide_temporal' && v.id_pub === 'IDPUB1' && v.grupo_jid === SOL.grupo_jid && alCli.redisSet[0].ttl === 900 && t.envios.every(e => e.fila_id === 55 && e.estado_fila === 'temporal_pedido'),
          '   ...y deja anotado que la espera (15 min), con el RST y el grupo al que hay que llevarla');
    }
  }
  chk(correr('temporal', { modo: 'real', grupo: SOL_GRUPO, pub: Object.assign({}, SOL_PUB, { banco: 'Pichincha' }), extra: { cita: 'IDPUB1' } }).envios.length === 0, '"temporal" citando un RST que NO es de Solidario: no pasa nada');
  chk(correr('temporal', { modo: 'real', grupo: SOL_GRUPO, pub: null, extra: { cita: 'OTRO' } }).envios.every(e => e.jid === AVISOS), '"temporal" citando algo que NO es nuestro: no le escribe al banco ni al cliente (solo la vista previa)');
  chk(!correr('temporal', { modo: 'real', grupo: SOL_GRUPO, pub: SOL_PUB }).pasa, '"temporal" sin citar nada: no pasa nada');
  chk(correr('temporal', { modo: 'ensayo', grupo: SOL_GRUPO, pub: SOL_PUB, extra: { cita: 'IDPUB1' } }).envios.length === 0, 'en modo ENSAYO no le contesta a nadie');

  // 2) el cliente manda la clave que le llego
  for (const [etiqueta, texto] of [['el mensaje del banco', SMS], ['solo los digitos', '919180'], ['digitos con una palabra', 'clave 919180']]) {
    const t = real(texto, { temporal: TEMP });
    const alGrupo = t.envios.find(e => e.etapa === 'banco'), alCli = t.envios.find(e => e.etapa === 'cliente');
    chk(t.pasa && t.envios.length === 2 && t.envios[0].etapa === 'banco' && alGrupo.jid === SOL.grupo_jid && alGrupo.texto === texto && alGrupo.citar === 'IDPUB1'
        && alCli.texto === 'Ok, recibido' && alCli.jid === GRUPO.grupo_jid && alCli.citar === t.fila.mensaje_id && sticker(t).length === 0, 'el cliente manda ' + etiqueta + ': "Ok, recibido" y se la lleva al grupo Solidario CITANDO el RST (primero al grupo)', '-> ' + t.envios.map(e => e.etapa + ':' + String(e.texto).slice(0, 20)));
    if (etiqueta === 'el mensaje del banco') chk(JSON.parse(alGrupo.redisSet[0].valor).estado === 'usado' && alGrupo.redisSet[0].ttl === 60 && t.envios.every(e => e.estado_fila === 'temporal_enviado') && !t.envios.some(e => /Faltan/.test(String(e.texto))), '   ...se gasta (no se vuelve a entregar) y NO lo toma por un RST con datos faltantes');
  }
  chk(real(SMS).envios.length === 0 && real('919180').envios.length === 0, 'si el cobrador NO la habia pedido (o ya paso el tiempo): no se hace nada con ese numero');
  chk(real('mi cedula es 123456 y mi otro numero 654321', { temporal: TEMP }).envios.length === 0, 'con dos numeros de 6 digitos distintos no adivina cual es: no hace nada');
  chk(real('ya te la mando en un momento', { temporal: TEMP }).envios.length === 0, 'una charla mientras espera: nada');
  const nuevo = real(['Banco: solidario', 'Monto: 100', 'Tlf: 0990000007', 'Cedula: 1700000008', 'Codigo: 874454'].join(SALTO), { temporal: TEMP });
  chk(bancos(nuevo).length === 1 && DEST_DE(bancos(nuevo)[0].jid) === 'SOLIDARIO' && /Código: 874454/.test(bancos(nuevo)[0].texto) && !nuevo.envios.some(e => e.texto === 'Ok, recibido'), 'un RST NUEVO de Solidario completo mientras espera: es un RST, no la clave temporal');
  const sinGrupo = real(SMS, { temporal: Object.assign({}, TEMP, { grupo_jid: '999@g.us' }) });
  chk(sinGrupo.envios.length === 1 && sinGrupo.envios[0].jid === AVISOS && /NO se entregó/.test(sinGrupo.envios[0].texto), 'si el grupo no es de la tabla: no se le escribe, solo un aviso en avisos');
  const ens = correr(SMS, { temporal: TEMP });
  chk(ens.envios.length === 1 && ens.envios[0].jid === AVISOS && !/919180/.test(ens.envios[0].texto) && /iría a SOLIDARIO/.test(ens.envios[0].texto), 'en ENSAYO la vista previa tapa la clave');
  // 3) lo que dejaba pasar el filtro
  chk(correr('919180', { modo: 'real', temporal: TEMP }).pasa && correr(SMS, { modo: 'real' }).pasa, 'el filtro deja pasar un mensaje con un numero de 6 digitos (despues se confirma si esperaban esa clave)');
  { const ch = correr('hola buenas tardes', { modo: 'real', temporal: TEMP });
    chk(bancos(ch).length === 0 && ch.envios.length === 1 && /^Buenas tardes 👋/.test(ch.envios[0].texto), 'y una charla no va al banco (solo se le devuelve el saludo, 21/12)', '-> ' + JSON.stringify(ch.envios.map(e => e.texto))); }
}

console.log('=== 16) RST REPETIDO: el mismo codigo dos veces en poco tiempo NO se publica dos veces (revision diaria 25/11) ===');
{
  // Caso real (datos inventados): el cliente mando un Pichincha y al minuto el mismo, con el mismo codigo pero otro telefono.
  const PICH = ['Pichincha', 'Código: 5478', 'Teléfono: 0990000004', 'Monto: $200'].join(SALTO);
  const PICH_OTRO_TEL = ['Pichincha', 'Código: 5478', 'Teléfono: 0990000044', 'Monto: $200'].join(SALTO);
  // una fila de "Retiros Recientes": un retiro de este mismo grupo, de hace 2 minutos
  const antes = (texto, extra) => Object.assign({ mensaje_id: 'ANTES' + (++n), estado: 'publicado',
    fecha_mensaje: new Date(new Date(ABIERTO).getTime() - 2 * 60000).toISOString(), datos: entender(texto).datos }, extra || {});
  const avisos = r => r.envios.filter(e => e.etapa === 'aviso' && e.jid === AVISOS);

  let p = real(PICH_OTRO_TEL, { recientes: [antes(PICH)] });
  chk(bancos(p).length === 0, 'mismo banco y mismo codigo de hace 2 min -> NO se publica otra vez en el banco', '-> ' + bancos(p).length);
  chk(avisos(p).length === 1 && /MISMO código/.test(avisos(p)[0].texto) && /corrección/.test(avisos(p)[0].texto), '...y se avisa en avisos que parece una corrección', '-> ' + JSON.stringify(avisos(p).map(e => e.texto)));
  chk(!avisos(p).some(e => /5478/.test(e.texto)), '...sin escribir el codigo en el aviso');
  chk(sticker(p).length === 0 && clienteTxt(p).length === 0, '...y al cliente no se le manda nada (ni sticker)');
  chk(p.envios.every(e => e.estado_fila === 'repetido'), '...la fila queda en estado "repetido"', '-> ' + JSON.stringify(p.envios.map(e => e.estado_fila)));

  p = real(PICH, { recientes: [antes(PICH)] });
  chk(bancos(p).length === 0 && avisos(p).length === 1, 'el MISMO mensaje mandado dos veces (otro id) -> tampoco se publica dos veces');

  p = real(PICH_OTRO_TEL, { recientes: [antes(PICH, { estado: 'verificar' })] });
  chk(bancos(p).length === 1 && avisos(p).length === 0, 'si el banco lo devolvio con "Verificar", el corregido SI se publica (es a proposito)');

  p = real(PICH, { recientes: [antes(['Pichincha', 'Código: 5478', 'Monto: $200'].join(SALTO))] });
  chk(bancos(p).length === 1, 'si el de antes estaba INCOMPLETO (le faltaba el telefono), el completo SI se publica');

  p = real(PICH, { recientes: [antes(['Pichincha', 'Código: 1111', 'Teléfono: 0990000004', 'Monto: $200'].join(SALTO))] });
  chk(bancos(p).length === 1, 'otro codigo (aunque sea el mismo banco y monto) -> SI se publica');

  p = real(PICH, { recientes: [antes(['Produbanco', 'C.I: 1700000001', 'Código: 5478', 'Monto: 200$'].join(SALTO))] });
  chk(bancos(p).length === 1, 'el mismo numero en OTRO banco -> SI se publica');

  const GYE = c2 => ['Banco: Guayaquil', 'C1: 2403', 'C2: ' + c2, 'Teléfono: +593 99 000 0005', 'Monto: 500'].join(SALTO);
  p = real(GYE('9999'), { recientes: [antes(GYE('2790'))] });
  chk(bancos(p).length === 1, 'Guayaquil con UNO solo de los dos codigos igual -> SI se publica (son otros codigos)');
  p = real(GYE('2790'), { recientes: [antes(GYE('2790'))] });
  chk(bancos(p).length === 0 && avisos(p).length === 1, 'Guayaquil con los DOS codigos iguales -> no se publica otra vez');

  p = real(PICH, { recientes: [antes(PICH), { mensaje_id: 'ROTA', estado: 'publicado', fecha_mensaje: 'x', datos: '{no es json' }] });
  chk(bancos(p).length === 0 && avisos(p).length === 1, 'una fila rara en "Retiros Recientes" no rompe nada');

  const JEP = ['BANCO: Jep', 'Monto: $300', 'OTP: 796988', 'CI: 2100000006', 'Clave: 1111'].join(SALTO);
  p = real(JEP, { jep: CAJERO, recientes: [antes(JEP)] });
  chk(bancos(p).length === 1, 'JEP: el RST que espero al cobrador y se reenvia con el mismo codigo SI se publica');

  p = correr(PICH_OTRO_TEL, { recientes: [antes(PICH)] });
  chk(p.envios.length === 1 && p.envios[0].etapa === 'ensayo' && /MISMO código/.test(p.envios[0].texto) && !/iría a PICHINCHA/.test(p.envios[0].texto),
      'en ENSAYO la vista previa muestra el aviso de repetido (y no "iría a PICHINCHA")');
}

console.log('');
console.log('=== 17) EL CLIENTE EDITA UN MENSAJE: WhatsApp manda la edicion cifrada (26/11) ===');
{
  // Una edicion llega como secretEncryptedMessage: trae el id del mensaje original y el texto CIFRADO.
  // El bot no puede leer lo que quedo escrito, asi que pide que lo manden de nuevo.
  const editar = idOriginal => ({ extra: { mensaje: { secretEncryptedMessage: { targetMessageKey: { id: idOriginal } } } } });
  const PICH = ['Banco: Pichincha', 'Código: 4321', 'Teléfono: 0990000009', 'Monto: 150'].join(SALTO);
  const filaRst = { id: 931, mensaje_id: 'MSGRST1', tipo: 'rst', banco: 'Pichincha', estado: 'publicado',
                    fecha_mensaje: new Date(new Date(ABIERTO).getTime() - 60000).toISOString(),
                    datos: { n_registros: 1, registros: [{ tipo: 'rst', banco: 'Pichincha', monto_usd: 150, datos: { codigos: ['4321'], telefono: '0990000009' } }] } };

  const f = entender('', editar('MSGRST1').extra);
  chk(!!f && f.tipo === 'otro' && f.datos.evento === 'edicion' && f.datos.editado_id === 'MSGRST1', 'la edicion se registra (tipo otro, que la tabla SI acepta) con el id del mensaje que cambio', '-> ' + JSON.stringify(f && [f.tipo, f.datos.editado_id]));

  let p = correr('', Object.assign({ recientes: [filaRst] }, editar('MSGRST1')));
  chk(p.pasa, 'una edicion de un RST reciente llega a Decidir Publicacion');
  chk(p.envios.length === 1 && p.envios[0].etapa === 'ensayo' && /editó un retiro/.test(p.envios[0].texto) && /Pichincha/.test(p.envios[0].texto),
      'en ENSAYO sale la vista previa avisando que edito un retiro', '-> ' + JSON.stringify(p.envios.map(e => String(e.texto).slice(0, 70))));
  chk(p.envios[0].fila_id === 931 && p.envios[0].estado_fila === 'verificar',
      'el estado va a la fila del RST ORIGINAL (931) y queda en "verificar", aun en ensayo', '-> ' + JSON.stringify([p.envios[0].fila_id, p.envios[0].estado_fila]));

  const r = correr('', Object.assign({ recientes: [filaRst], modo: 'real' }, editar('MSGRST1')));
  const alCliente = r.envios.filter(e => e.etapa === 'cliente');
  chk(alCliente.length === 1 && alCliente[0].citar === 'MSGRST1' && /envíe los datos de nuevo/.test(alCliente[0].texto),
      'en REAL se le escribe al cliente citando el mensaje que edito', '-> ' + JSON.stringify(alCliente.map(e => String(e.texto).slice(0, 60))));
  chk(r.envios.some(e => e.etapa === 'aviso' && e.jid === AVISOS), 'y queda un aviso para que una persona lo revise');
  chk(!r.envios.some(e => DEST_DE(e.jid)), 'una edicion NUNCA publica nada en un grupo de banco');

  // Lo que se edita puede no ser un retiro: ahi no hay nada que corregir.
  chk(!correr('', Object.assign({ recientes: [filaRst] }, editar('OTRO-MSG'))).envios.length, 'si edito un mensaje que no es RST ni cuenta: el bot no dice nada');
  chk(!correr('', Object.assign({ recientes: [] }, editar('MSGRST1'))).envios.length, 'si no hay nada reciente que casar: el bot no dice nada');

  const cuenta = { id: 940, mensaje_id: 'MSGCTA1', tipo: 'beneficiario', banco: 'Venezuela', estado: 'visto',
                   fecha_mensaje: new Date(new Date(ABIERTO).getTime() - 60000).toISOString(), datos: {} };
  p = correr('', Object.assign({ recientes: [cuenta] }, editar('MSGCTA1')));
  chk(p.envios.length === 1 && /editó una cuenta/.test(p.envios[0].texto) && p.envios[0].fila_id === 940,
      'si lo que edito fue una CUENTA, el aviso lo dice y apunta a esa fila', '-> ' + JSON.stringify(p.envios.map(e => String(e.texto).slice(0, 70))));

  // El reenvio corregido no se puede rechazar como "repetido": por eso la fila vieja queda en 'verificar'.
  const viejaVerificar = Object.assign({}, filaRst, { estado: 'verificar' });
  const reenvio = correr(PICH, { modo: 'real', recientes: [viejaVerificar] });
  chk(reenvio.envios.some(e => DEST_DE(e.jid)), 'el RST que el cliente reenvia despues SI se publica (la fila vieja esta en verificar)',
      '-> ' + JSON.stringify(reenvio.envios.map(e => DEST_DE(e.jid)).filter(Boolean)));
}

console.log('');
console.log('=== 18) PEDIDOS A PAISES: solo VISTA PREVIA en avisos, aun en modo real (pedido de Kelvin, 26/11) ===');
{
  // Los grupos de paises de la tabla (en la tabla real se llaman asi, sin acentos).
  const PAISES = ['VENEZUELA', 'BANESCO', 'COLOMBIA', 'PERU', 'BINANCE'].map((nombre, i) => ({ grupo_jid: '1203630000000002' + String(10 + i) + '@g.us', nombre, tipo: 'destino', activo: true }));
  const CON_PAISES = { destinos: DESTINOS.concat(PAISES) };
  const ES_PAIS = jid => PAISES.some(p => p.grupo_jid === jid) || !!DEST_DE(jid);
  const VE = ['Banco de Venezuela', '01020000000000000001', 'Maria Prueba', 'CI 10000001', '100$'].join(SALTO);
  const BANESCO = ['01340000000000000002', 'Jose Prueba', 'V-10000002', 'Bs 50.000'].join(SALTO);
  const NEQUI = ['Nequi 3000000001', 'Pedro Prueba', 'cc 1000000001', '150.000 cop'].join(SALTO);
  const BILLETERA = 'TXyzPRUEBAprueba12345678901234567';
  // OJO: el RST tiene que tener el banco y el codigo en el MISMO renglon para que el lector lo separe de la cuenta que
  // viene despues ("Pichincha" solo en un renglon + la cuenta = se lee todo como UNA cuenta; limitacion conocida, 26/11).
  const PICH = ['Pichincha código: 5478', 'Teléfono: 0990000004', 'Monto: $200'].join(SALTO);

  let p = correr(VE, CON_PAISES);
  chk(p.pasa, 'un pedido del cliente SI pasa el filtro "Hace Falta Publicar?"');
  chk(p.envios.length === 1 && p.envios[0].jid === AVISOS && p.envios[0].etapa === 'ensayo', 'en ENSAYO: una sola vista previa, en el grupo de avisos',
      '-> ' + JSON.stringify(p.envios.map(e => [e.etapa, e.jid])));
  const t = p.envios[0].texto;
  console.log('     ' + t.split(SALTO).join(SALTO + '     '));
  chk(/📦 PEDIDO → iría a VENEZUELA:/.test(t), 'dice a que grupo iria (VENEZUELA)');
  chk(t.indexOf('CLIENTE PRUEBA' + SALTO + 'RST o CUENTA (?)' + SALTO + SALTO + 'Banco de Venezuela') !== -1,
      'como lo pasa la operadora: el NOMBRE en mayusculas, en la 2da linea como paga y debajo sus datos', '-> ' + JSON.stringify(t));
  chk(/01020000000000000001/.test(t) && /Maria Prueba/.test(t), 'con la cuenta y el titular tal cual los mando el cliente');
  chk(!/⚠️/.test(t), 'un pedido completo no lleva advertencias');

  chk(/iría a BANESCO:/.test(correr(BANESCO, CON_PAISES).envios[0].texto), 'una cuenta Banesco (0134) iria a BANESCO');
  chk(/iría a COLOMBIA:/.test(correr(NEQUI, CON_PAISES).envios[0].texto), 'un Nequi iria a COLOMBIA');
  p = correr(['Yape 900000001', 'Rosa Prueba', 'Perú', '105 soles'].join(SALTO), CON_PAISES);
  chk(/iría a PERÚ:/.test(p.envios[0].texto) && !/No hay grupo/.test(p.envios[0].texto), 'un Yape iria a PERU (el grupo sin acento de la tabla SI se encuentra)', '-> ' + p.envios[0].texto.split(SALTO)[2]);

  p = correr('USDT TRC20' + SALTO + BILLETERA, CON_PAISES);
  chk(/iría a BINANCE, en 2 mensajes:/.test(p.envios[0].texto) && /Sin monto: falta que diga cuánto/.test(p.envios[0].texto), 'una billetera sin monto: va a BINANCE y avisa que falta el monto',
      '-> ' + JSON.stringify(p.envios[0].texto.split(SALTO).slice(-1)));

  p = correr(NEQUI, { destinos: DESTINOS.concat(PAISES.filter(x => x.nombre !== 'COLOMBIA')) });
  chk(/No hay grupo COLOMBIA en la tabla/.test(p.envios[0].texto), 'si el grupo del pais no esta en la tabla, lo dice');
  p = correr(['Uruguay', 'Cuenta 1234567890123', 'Ana Prueba', '100$'].join(SALTO), CON_PAISES);
  chk(p.envios.length === 1 && /Uruguay: no hay grupo para ese país/.test(p.envios[0].texto), 'un pais sin grupo (Uruguay): lo dice', '-> ' + JSON.stringify((p.envios[0] || {}).texto));

  // Dos cuentas en un mensaje
  p = correr(VE + SALTO + BANESCO, CON_PAISES);
  chk(/📦 PEDIDO \(2 cuentas\) → iría a VENEZUELA y BANESCO:/.test(p.envios[0].texto), 'dos cuentas en un mensaje: las dos, cada una a su grupo', '-> ' + p.envios[0].texto.split(SALTO)[2]);

  // EN REAL tampoco se publica nada en un grupo de pais (todavia no se decidio cuando: ¿al confirmar el pago?)
  p = correr(VE, Object.assign({ modo: 'real' }, CON_PAISES));
  chk(p.envios.length === 1 && p.envios[0].jid === AVISOS && /🧪 ENSAYO/.test(p.envios[0].texto) && /📦 PEDIDO/.test(p.envios[0].texto),
      'en modo REAL un pedido sigue siendo SOLO vista previa en avisos', '-> ' + JSON.stringify(p.envios.map(e => [e.etapa, e.jid])));
  chk(!p.envios.some(e => ES_PAIS(e.jid)), 'y NUNCA va a un grupo de pais ni de banco');
  chk(!p.envios.some(e => e.soloEnsayo), 'la marca interna "soloEnsayo" no sale del nodo');
  chk(p.envios[0].estado_fila === 'ensayo', 'la fila del pedido queda en "ensayo"', '-> ' + p.envios[0].estado_fila);

  // Un RST y un pedido en el MISMO mensaje, en real: el RST se publica; el pedido, solo vista previa.
  p = correr(PICH + SALTO + SALTO + VE, Object.assign({ modo: 'real' }, CON_PAISES));
  const alBanco = p.envios.filter(e => e.etapa === 'banco');
  const previa = p.envios.filter(e => e.jid === AVISOS && /📦 PEDIDO/.test(e.texto));
  chk(alBanco.length === 1 && DEST_DE(alBanco[0].jid) === 'PICHINCHA', 'RST + pedido en real: el RST SI va a PICHINCHA', '-> ' + JSON.stringify(p.envios.map(e => [e.etapa, DEST_DE(e.jid) || e.jid])));
  chk(previa.length === 1 && !/Pichincha/i.test(previa[0].texto.split('📦')[0].split(SALTO).slice(2).join(' ')), 'y el pedido va aparte, solo como vista previa');
  chk(!p.envios.some(e => PAISES.some(x => x.grupo_jid === e.jid)), 'ningun mensaje a un grupo de pais');

  // Lo que escribe la operadora o Kelvin en el grupo del cliente NO es un pedido del cliente.
  chk(!correr(VE, Object.assign({ extra: { numero: '593990000003' } }, CON_PAISES)).envios.length, 'la cuenta que escribe la OPERADORA en el grupo no dispara nada');
  chk(!correr(VE, Object.assign({ extra: { fromMe: true, numero: '' } }, CON_PAISES)).envios.length, 'ni la que escribe Kelvin');
  // Y en un grupo de DESTINO tampoco (ahi el equipo publica los pedidos).
  chk(!correr(VE, Object.assign({ grupo: Object.assign({}, BANCO_GRUPO, { nombre: 'VENEZUELA' }) }, CON_PAISES)).envios.length, 'un pedido publicado en un grupo de pais no dispara nada');
}

console.log('');
console.log('=== 19) LA "LLAVE DEL GRUPO" pegada al mensaje NO lo tira (bug encontrado el 26/11) ===');
{
  // WhatsApp le pega la llave del grupo (senderKeyDistributionMessage) al PRIMER mensaje que alguien manda en un rato.
  // El bot tiraba ese mensaje entero: en 48 h se perdieron ~200, entre ellos 8 RST y 8 pedidos de clientes.
  const LLAVE = { senderKeyDistributionMessage: { groupId: '120363000000000001@g.us', axolotlSenderKeyDistributionMessage: 'AAAA' }, messageContextInfo: {} };
  const PICH1 = ['Pichincha código: 5478', 'Teléfono: 0990000004', 'Monto: $200'].join(SALTO);
  let f = entender('', { mensaje: Object.assign({ conversation: PICH1 }, LLAVE) });
  chk(f && f.tipo === 'rst', 'un RST con la llave pegada SI se lee', '-> ' + (f && f.tipo));
  const p = correr('', { modo: 'real', extra: { mensaje: Object.assign({ conversation: PICH1 }, LLAVE) } });
  chk(p.envios.some(e => DEST_DE(e.jid) === 'PICHINCHA'), 'y en real se publica en su banco, como cualquier RST');
  f = entender('', { mensaje: Object.assign({ conversation: ['Nequi 3000000001', 'Pedro Prueba', '150.000 cop'].join(SALTO) }, LLAVE) });
  chk(f && f.tipo === 'beneficiario', 'un pedido con la llave pegada SI se lee', '-> ' + (f && f.tipo));
  f = entender('', { mensaje: Object.assign({ imageMessage: { caption: '' } }, LLAVE) });
  chk(f && f.tipo === 'captura', 'una foto con la llave pegada SI se registra');
  chk(entender('', { mensaje: LLAVE }) === null, 'la llave SOLA (sin texto, foto ni audio) se sigue ignorando');
  chk(entender('', { mensaje: Object.assign({ stickerMessage: {} }, LLAVE) }) === null, 'un sticker con la llave se sigue ignorando');
}

console.log('');
console.log('=== 20) BANCO MAL ESCRITO: "¿Su retiro es de Produbanco?" y el si / no del cliente (Mario E, 26/11) ===');
{
  // Caso real (datos inventados): "*produbaco*" con todo lo demas bien. Antes el RST se perdia entero.
  const PRODUBACO = ['*produbaco*', 'marquez', '', ' monto  350$', 'cedula  1700000011', 'clave 167688', 'celular  0990000012'].join(SALTO);
  let f = entender(PRODUBACO);
  let r = reg0(f);
  chk(f.tipo === 'rst' && r.banco === 'Produbanco' && r.datos.banco_dudoso === 'produbaco' && r.monto_usd === 350, '"produbaco" se lee como un RST de Produbanco, marcado como dudoso',
      '-> ' + JSON.stringify(r && { tipo: r.tipo, banco: r.banco, dudoso: r.datos.banco_dudoso, usd: r.monto_usd }));
  let p = real(PRODUBACO);
  chk(p.pasa && bancos(p).length === 0 && sticker(p).length === 0, 'NO se publica en el banco todavia (ni sticker)', '-> ' + JSON.stringify(p.envios.map(e => e.etapa)));
  chk(clienteTxt(p).length === 1 && clienteTxt(p)[0].texto === '¿Su retiro de 350$ es de Produbanco? Responda sí o no, por favor.' && clienteTxt(p)[0].citar,
      'al cliente, citando su mensaje: "¿Su retiro de 350$ es de Produbanco? Responda sí o no"', '-> ' + JSON.stringify(clienteTxt(p).map(e => e.texto)));
  chk(p.envios.every(e => e.estado_fila === 'confirmar_banco'), 'la fila queda en "confirmar_banco"', '-> ' + JSON.stringify(p.envios.map(e => e.estado_fila)));
  p = correr(PRODUBACO);
  chk(p.envios.length === 1 && p.envios[0].jid === AVISOS && /Responda sí o no/.test(p.envios[0].texto) && /escribió "produbaco"/.test(p.envios[0].texto)
      && p.envios[0].estado_fila === 'confirmar_banco', 'en ENSAYO: la pregunta va como vista previa y la fila igual queda en "confirmar_banco"', '-> ' + JSON.stringify(p.envios.map(e => [e.jid, e.estado_fila])));

  // Otras letras comidas, de mas o volteadas
  const otros = [['pichinca', 'Pichincha', ['pichinca', 'Código: 5478', 'Teléfono: 0990000004', 'Monto: $200']],
                 ['pinchincha', 'Pichincha', ['Banco pinchincha', 'Código: 5478', 'Teléfono: 0990000004', 'Monto: $200']],
                 ['guayaqil', 'Guayaquil', ['guayaqil', 'C1: 2403', 'C2: 2790', 'Teléfono: 0990000005', 'Monto: 500']],
                 ['guallaquil (2 letras en un nombre largo)', 'Guayaquil', ['guallaquil', 'C1: 2403', 'C2: 2790', 'Teléfono: 0990000005', 'Monto: 500']],
                 ['pacfico', 'Pacífico', ['pacfico', 'Monto: 100$', 'Código: 474927', 'Cedula: 0900000002', 'Teléfono: 0990000003']],
                 ['bolivarino', 'Bolivariano', ['Banco bolivarino', 'Monto: 380', 'Código: 068521', 'Celular: 0990000009', 'Cédula: 0900000010']]];
  for (const [et, banco, lineas] of otros){
    const x = reg0(entender(lineas.join(SALTO)));
    chk(x && x.tipo === 'rst' && x.banco === banco && !!x.datos.banco_dudoso, '"' + et + '" -> ' + banco + ' (dudoso)', '-> ' + JSON.stringify(x && { banco: x.banco, d: x.datos.banco_dudoso }));
  }
  // El banco bien escrito NO pregunta nada
  const BIEN = ['Produbanco', 'monto 350$', 'cedula 1700000011', 'clave 167688', 'celular 0990000012'].join(SALTO);
  chk(!reg0(entender(BIEN)).datos.banco_dudoso && bancos(real(BIEN)).length === 1, 'bien escrito: se publica directo, sin preguntar');
  // Una cuenta de Venezuela con "Bolivariana" no se vuelve un RST de Bolivariano
  const VE = ['Banco de Venezuela', '01020000000000000001', 'Republica Bolivariana', 'Maria Prueba', 'CI 10000001', '100$'].join(SALTO);
  chk(reg0(entender(VE)).tipo === 'beneficiario', '"República Bolivariana" en una cuenta de Venezuela sigue siendo una cuenta');
  // Incompleto y mal escrito: se piden los datos que faltan (el mensaje ya nombra el banco) y no se pregunta si/no
  p = real(['produbaco', 'monto 350$', 'clave 167688'].join(SALTO));
  chk(clienteTxt(p).length === 1 && /^Faltan estos datos para tu RST de Produbanco: la cédula/.test(clienteTxt(p)[0].texto), 'mal escrito e incompleto: se le piden los datos que faltan', '-> ' + JSON.stringify(clienteTxt(p).map(e => e.texto)));

  // ---------- el cliente contesta ----------
  const pendiente = (extra) => Object.assign({ id: 501, mensaje_id: 'PREGUNTADO1', tipo: 'rst', banco: 'Produbanco', autor_rol: 'cliente', estado: 'confirmar_banco',
    fecha_mensaje: new Date(new Date(ABIERTO).getTime() - 3 * 60000).toISOString(), datos: entender(PRODUBACO).datos }, extra || {});
  for (const si of ['si', 'Sí', 'siii', 'Si señor', 'claro', 'correcto', '👍']){
    p = real(si, { recientes: [pendiente()] });
    chk(p.pasa && bancos(p).length === 1 && DEST_DE(bancos(p)[0].jid) === 'PRODUBANCO', '"' + si + '" -> se publica en PRODUBANCO', '-> ' + JSON.stringify(p.envios.map(e => e.etapa)));
  }
  p = real('si', { recientes: [pendiente()] });
  chk(sticker(p).length === 1, '...con su sticker "RST Recibido"');
  chk(/^CLIENTE PRUEBA\n\nPRODUBANCO\nMonto: 350\$\nCódigo: 167688/.test(bancos(p)[0].texto), '...con el bloque de siempre (PRODUBANCO bien escrito)', '-> ' + JSON.stringify(bancos(p)[0].texto));
  chk(bancos(p)[0].mapa.id_msg_cliente === 'PREGUNTADO1' && bancos(p)[0].mapa.fila_id === 501, '...y el banco queda conectado con el mensaje ORIGINAL del retiro (para el "Verificar")', '-> ' + JSON.stringify(bancos(p)[0].mapa));
  chk(p.envios.every(e => e.fila_id === 501 && e.estado_fila === 'publicado'), '...la fila del retiro (no la del "si") queda "publicado"', '-> ' + JSON.stringify(p.envios.map(e => [e.fila_id, e.estado_fila])));
  chk(!!bancos(p)[0].vigila, '...y se vigila su vencimiento');
  p = correr('si', { recientes: [pendiente()] });
  chk(p.envios.length === 1 && p.envios[0].jid === AVISOS && /iría a PRODUBANCO/.test(p.envios[0].texto) && p.envios[0].fila_id === 501 && p.envios[0].estado_fila === 'ensayo',
      'en ENSAYO: el "si" muestra la publicacion como vista previa y la fila queda en "ensayo"', '-> ' + JSON.stringify(p.envios.map(e => [e.fila_id, e.estado_fila])));

  for (const no of ['no', 'No', 'nop', 'negativo']){
    p = real(no, { recientes: [pendiente()] });
    chk(bancos(p).length === 0 && clienteTxt(p).length === 1 && /verifique, corrija y envíe nuevamente/.test(clienteTxt(p)[0].texto) && clienteTxt(p)[0].citar === 'PREGUNTADO1',
        '"' + no + '" -> no se publica; se le pide que lo mande de nuevo (citando su retiro)', '-> ' + JSON.stringify(p.envios.map(e => e.texto)));
  }
  p = real('no', { recientes: [pendiente()] });
  chk(p.envios.every(e => e.fila_id === 501 && e.estado_fila === 'verificar'), '...y la fila del retiro queda en "verificar"');

  // Lo que NO es la respuesta
  chk(!real('si', { recientes: [] }).envios.length, '"si" sin ninguna pregunta pendiente: no pasa nada');
  chk(!real('si', { recientes: [pendiente({ estado: 'publicado' })] }).envios.length, '"si" si el ultimo retiro ya estaba publicado: no pasa nada');
  chk(!real('si', { recientes: [pendiente(), pendiente({ id: 502, mensaje_id: 'OTRO', estado: 'publicado', fecha_mensaje: new Date(new Date(ABIERTO).getTime() - 60000).toISOString() })] }).envios.length,
      '"si" si DESPUES de la pregunta mando otro retiro: no se toca el viejo');
  chk(!real('no se', { recientes: [pendiente()] }).envios.length, '"no sé" no es un no');
  chk(!real('no tengo el codigo todavia, ya se lo paso apenas me llegue', { recientes: [pendiente()] }).envios.length, 'un mensaje largo que empieza con "no" no es la respuesta');
  chk(!real('si', { recientes: [pendiente()], extra: { numero: '593990000003' } }).envios.length, 'el "si" de la OPERADORA no cuenta');
  // Un RST nuevo (bien escrito) mientras hay una pregunta pendiente: se trata normal
  p = real(['Pichincha', 'Código: 5478', 'Teléfono: 0990000004', 'Monto: $200'].join(SALTO), { recientes: [pendiente()] });
  chk(bancos(p).length === 1 && DEST_DE(bancos(p)[0].jid) === 'PICHINCHA' && p.envios.every(e => e.fila_id === 77), 'un RST nuevo con la pregunta pendiente: se publica el nuevo, normal');
  // El retiro que espera la respuesta no cuenta como "repetido" de otro
  p = real(BIEN, { recientes: [pendiente()] });
  chk(bancos(p).length === 1, 'si lo reenvia bien escrito (mismo codigo) mientras espera: SI se publica, no es "repetido"');
  // Editar el mensaje que se le pregunto: se le pide que lo mande de nuevo (como cualquier edicion)
  p = real('', { recientes: [pendiente()], extra: { mensaje: { secretEncryptedMessage: { targetMessageKey: { id: 'PREGUNTADO1' } } } } });
  chk(clienteTxt(p).length === 1 && /editó su mensaje/.test(clienteTxt(p)[0].texto) && p.envios.every(e => e.fila_id === 501), 'si edita el mensaje que se le pregunto: se le pide que lo mande de nuevo');

  // Mal escrito junto con otro retiro en el MISMO mensaje: se publica el bueno y del dudoso se pide revisar
  p = real(['Pichincha código: 5478', 'Teléfono: 0990000004', 'Monto: $200', '', 'produbaco cedula 1700000011 clave 167688 monto 350$'].join(SALTO));
  chk(bancos(p).length === 1 && DEST_DE(bancos(p)[0].jid) === 'PICHINCHA', 'mal escrito junto con otro retiro: el bueno SI se publica', '-> ' + JSON.stringify(p.envios.map(e => [e.etapa, DEST_DE(e.jid)])));
  chk(clienteTxt(p).length === 1 && /produbaco/.test(clienteTxt(p)[0].texto) && !/Responda sí o no/.test(clienteTxt(p)[0].texto), '...y del mal escrito se le pide revisarlo (sin pregunta si/no)', '-> ' + JSON.stringify(clienteTxt(p).map(e => e.texto)));
  chk(p.envios.every(e => e.estado_fila !== 'confirmar_banco'), '...y la fila no queda esperando respuesta');

  // ---------- parece un RST pero no dice el banco ----------
  const SIN = ['RST', 'monto 200$', 'codigo 5478', 'celular 0990000004'].join(SALTO);
  r = reg0(entender(SIN));
  chk(r && r.tipo === 'rst' && r.banco === null && r.datos.sin_banco === true, 'un RST sin banco se registra (sin_banco)', '-> ' + JSON.stringify(r && { tipo: r.tipo, banco: r.banco }));
  p = real(SIN);
  chk(bancos(p).length === 0 && clienteTxt(p).length === 1 && /^Por favor, envíe su RST solo en texto, en un solo mensaje y con el nombre del banco, así:\nBanco:\nCódigos:\nTeléfono Y\/o cédula:\nMonto: \$$/.test(clienteTxt(p)[0].texto), '...y se le pide el RST solo en texto, en orden y con el banco (Kelvin, 04/12)',
      '-> ' + JSON.stringify(p.envios.map(e => e.texto)));
  chk(!real(['monto 200$', 'celular 0990000004'].join(SALTO)).envios.length, 'un celular y un monto sin codigo ni "RST": no se pregunta nada (puede ser cualquier cosa)');
  chk(reg0(entender(['Nequi 3000000001', 'Pedro Prueba', 'cc 1000000001', '150.000 cop'].join(SALTO))).tipo === 'beneficiario', 'una cuenta (Nequi) sigue siendo una cuenta');
  chk(!real('Retiro de 200$ por favor, codigo 5478 mi correo es prueba@example.com 0990000004').envios.some(e => /envíe su RST solo en texto/.test(e.texto || '')), 'con un correo no se toma como RST sin banco');
}

console.log('');
console.log('=== 21) REVISION DEL 27/11: monto pegado al banco, Guayaquil sin banco, pedido en varios mensajes y Brasil con CPF ===');
{
  // ---------- a) el monto pegado al nombre del banco (caso real, 26/11) ----------
  // Los pedazos del celular ("099 000 0004") tenian numeros de 3 cifras que tapaban el monto.
  const MONTO_PEGADO = ['Pichincha 140', '099 000 0004', 'Codigo 5478'].join(SALTO);
  let r = reg0(entender(MONTO_PEGADO));
  chk(r && r.banco === 'Pichincha' && r.monto_usd === 140, '"Pichincha 140 / 099 000 0004 / Codigo 5478": el 140 es el monto', '-> ' + JSON.stringify(r && { banco: r.banco, usd: r.monto_usd }));
  let p = real(MONTO_PEGADO);
  chk(bancos(p).length === 1 && DEST_DE(bancos(p)[0].jid) === 'PICHINCHA', '...y se publica en PICHINCHA', '-> ' + JSON.stringify(p.envios.map(e => e.texto)));
  p = real(['Pichincha', '099 000 0004', 'Codigo 5478'].join(SALTO));
  chk(bancos(p).length === 0 && clienteTxt(p).length === 1 && /el monto/.test(clienteTxt(p)[0].texto), 'sin monto de verdad: se le sigue pidiendo el monto', '-> ' + JSON.stringify(p.envios.map(e => e.texto)));
  p = real(['Produbanco 300', 'Cedula 1700000011', 'Codigo 175588'].join(SALTO));
  chk(bancos(p).length === 1 && /Monto: 300\$/.test(bancos(p)[0].texto), 'sin celular tambien: "Produbanco 300" -> monto 300', '-> ' + JSON.stringify(p.envios.map(e => e.texto)));

  // ---------- b) no dice el banco, pero trae 2 codigos de 4 cifras = Guayaquil (caso real, 27/11) ----------
  const SIN_BANCO_2COD = ['Primer Código: 2403', '', 'Segundo Código: 2790', '', 'Cedula: 0900000010', '', 'Celular: 0990000005', '', '$470'].join(SALTO);
  r = reg0(entender(SIN_BANCO_2COD));
  chk(r && r.tipo === 'rst' && r.banco === 'Guayaquil' && r.datos.banco_deducido === true && r.monto_usd === 470, '2 códigos de 4 sin banco: se lee como Guayaquil (deducido)',
      '-> ' + JSON.stringify(r && { banco: r.banco, d: r.datos.banco_deducido, usd: r.monto_usd }));
  p = real(SIN_BANCO_2COD);
  chk(bancos(p).length === 0 && sticker(p).length === 0, '...NO se publica sin preguntar');
  chk(clienteTxt(p).length === 1 && clienteTxt(p)[0].texto === '¿Su retiro de 470$ es de Guayaquil? Responda sí o no, por favor.' && clienteTxt(p)[0].citar,
      '...se le pregunta "¿Su retiro de 470$ es de Guayaquil? Responda sí o no"', '-> ' + JSON.stringify(clienteTxt(p).map(e => e.texto)));
  chk(p.envios.every(e => e.estado_fila === 'confirmar_banco'), '...y la fila queda en "confirmar_banco"');
  p = correr(SIN_BANCO_2COD);
  chk(p.envios.length === 1 && /no dijo el banco, pero 2 códigos de 4 cifras son de Guayaquil/.test(p.envios[0].texto), 'en ENSAYO la vista previa dice por qué pregunta', '-> ' + JSON.stringify(p.envios.map(e => e.texto)));
  const PEND = { id: 601, mensaje_id: 'GYE1', tipo: 'rst', banco: 'Guayaquil', autor_rol: 'cliente', estado: 'confirmar_banco',
                 fecha_mensaje: new Date(new Date(ABIERTO).getTime() - 2 * 60000).toISOString(), datos: entender(SIN_BANCO_2COD).datos };
  p = real('si', { recientes: [PEND] });
  chk(bancos(p).length === 1 && DEST_DE(bancos(p)[0].jid) === 'GUAYAQUIL' && /C1: 2403/.test(bancos(p)[0].texto), 'con su "sí" se publica en GUAYAQUIL', '-> ' + JSON.stringify(p.envios.map(e => [e.etapa, DEST_DE(e.jid)])));
  p = real('no', { recientes: [PEND] });
  chk(bancos(p).length === 0 && clienteTxt(p).length === 1 && /verifique, corrija/.test(clienteTxt(p)[0].texto), 'con un "no" se le pide que lo mande de nuevo');

  // ---------- el recordatorio despues del "sí": "Por favor, siempre colócale el nombre del banco." (pedido de Kelvin, 27/11) ----------
  const T0 = new Date(ABIERTO).getTime(), HACE = dias => T0 - dias * 86400000;
  const recordatorio = q => clienteTxt(q).filter(e => /nombre del banco\.$/.test(e.texto));
  p = real('si', { recientes: [PEND], sinBanco: [HACE(0.01)] });
  chk(recordatorio(p).length === 1 && recordatorio(p)[0].texto === 'Por favor, siempre colócale el nombre del banco.' && recordatorio(p)[0].citar === 'GYE1',
      'con el "sí": se publica y se le deja "Por favor, siempre colócale el nombre del banco." (citando su retiro)', '-> ' + JSON.stringify(clienteTxt(p).map(e => e.texto)));
  chk(p.envios.findIndex(e => e.etapa === 'banco') < p.envios.findIndex(e => e === recordatorio(p)[0]), '...despues de publicarlo en el banco');
  p = real('si', { recientes: [PEND], sinBanco: [HACE(3), HACE(0.01)] });
  chk(recordatorio(p).length === 1 && /^Por favor/.test(recordatorio(p)[0].texto), '2 veces en 7 días: sigue el "Por favor"');
  p = real('si', { recientes: [PEND], sinBanco: [HACE(5), HACE(2), HACE(0.01)] });
  chk(recordatorio(p).length === 1 && recordatorio(p)[0].texto === 'Es obligatorio que le coloques el nombre del banco.', 'la 3ra vez en 7 días: "Es obligatorio que le coloques el nombre del banco."',
      '-> ' + JSON.stringify(clienteTxt(p).map(e => e.texto)));
  p = real('si', { recientes: [PEND], sinBanco: [HACE(20), HACE(10), HACE(0.01)] });
  chk(recordatorio(p).length === 1 && /^Por favor/.test(recordatorio(p)[0].texto), 'las de hace más de 7 días no cuentan');
  p = correr('si', { recientes: [PEND], sinBanco: [HACE(5), HACE(2), HACE(0.01)] });
  chk(p.envios.length === 1 && /Es obligatorio que le coloques el nombre del banco/.test(p.envios[0].texto) && /ya van 3 veces/.test(p.envios[0].texto), 'en ENSAYO la vista previa muestra el recordatorio');
  // se cuenta cada RST sin el nombre del banco (tambien el de "¿de qué banco es?")
  const anota = q => (q.envios.flatMap(e => e.redisSet || []).find(s => /^sinBanco:/.test(s.clave)) || null);
  p = real(SIN_BANCO_2COD, { sinBanco: [HACE(2)] });
  let s = anota(p);
  chk(!!s && s.clave === 'sinBanco:' + GRUPO.grupo_jid && JSON.parse(s.valor).veces.length === 2 && s.ttl === 7 * 24 * 3600, 'al preguntar "¿es de Guayaquil?" se anota la vez (7 días)', '-> ' + JSON.stringify(s));
  s = anota(correr(SIN_BANCO_2COD));
  chk(!!s && JSON.parse(s.valor).veces.length === 1, '...tambien en ENSAYO');
  chk(!!anota(real(['RST', 'monto 200$', 'codigo 5478', 'celular 0990000004'].join(SALTO))), 'un RST sin banco (pregunta general) tambien cuenta');
  chk(!anota(real(['Pichincha código: 5478', 'Teléfono: 0990000004', 'Monto: $200'].join(SALTO))), 'un RST con su banco no cuenta');
  chk(!anota(real('si', { recientes: [PEND] })), 'el "sí" no cuenta otra vez');
  // el banco MAL ESCRITO ("produbaco") no lleva recordatorio: el nombre si lo puso
  const PEND2 = Object.assign({}, PEND, { mensaje_id: 'PRODU1', banco: 'Produbanco',
    datos: entender(['*produbaco*', 'monto 350$', 'cedula 1700000011', 'clave 167688', 'celular 0990000012'].join(SALTO)).datos });
  chk(!recordatorio(real('si', { recientes: [PEND2] })).length, 'el "sí" a un banco mal escrito ("produbaco") no lleva recordatorio');
  p = real(['RST', 'monto 200$', 'codigo 5478', 'celular 0990000004'].join(SALTO));
  chk(clienteTxt(p).length === 1 && /^Por favor, envíe su RST solo en texto/.test(clienteTxt(p)[0].texto), 'un solo código sin banco: se le pide el RST solo en texto, con el banco');
  p = real(['RST', 'monto 200$', 'codigo 175588', 'codigo 175599', 'celular 0990000004'].join(SALTO));
  chk(clienteTxt(p).length === 1 && /^Por favor, envíe su RST solo en texto/.test(clienteTxt(p)[0].texto), 'dos códigos de 6 sin banco: no se adivina (se le pide en texto, con el banco)');

  // ---------- d) Brasil: la llave PIX es el mismo numero de la cedula (CPF) (caso real, 26/11) ----------
  const BRASIL = ['Cuenta: Inter ', '123.456.789.42', 'Nombre: Pedro Prueba Rivera', 'Cédula: 12345678942', 'Brasil 🇧🇷', '20$', 'Tasa 5.40', '108'].join(SALTO);
  r = reg0(entender(BRASIL));
  chk(r && r.tipo === 'beneficiario' && r.pais === 'Brasil' && r.monto_usd === 20 && r.datos.destino_sugerido === 'BRASIL', 'cuenta de Brasil con el CPF igual a la cédula: es un pedido a BRASIL (antes: "pregunta")',
      '-> ' + JSON.stringify(r && { tipo: r.tipo, pais: r.pais, usd: r.monto_usd }));
  chk(entender(['Hay tasa para Brasil hoy?', 'Cédula: 12345678942'].join(SALTO)).tipo !== 'beneficiario', 'una pregunta de Brasil con una cédula no es un pedido');

  // ---------- c) un pedido en VARIOS mensajes del mismo cliente (casos reales, 26/11) ----------
  const PAISES = ['BINANCE', 'VENEZUELA', 'ZELLE'].map((nombre, i) => ({ grupo_jid: '1203630000000003' + String(10 + i) + '@g.us', nombre, tipo: 'destino', activo: true }));
  const CON = extra => Object.assign({ destinos: DESTINOS.concat(PAISES) }, extra || {});
  const BILL = 'Tabcdefghijkmnopqrstuvwxyz12345678';                     // billetera inventada
  const BIN = ['BINANCE 🔶', '', 'prueba.cliente@example.com', '', BILL].join(SALTO);
  const MONTO = ['Pedido USDT ', '', '300$'].join(SALTO);
  const fila = (texto, extra) => Object.assign({ id: 700 + (++n), estado: 'visto' }, entender(texto, extra));
  const previa = q => (q.envios.find(e => /📦 PEDIDO/.test(e.texto || '')) || {}).texto || '';

  let f = entender(MONTO);
  chk(f.tipo === 'otro' && f.datos.pieza && f.datos.pieza.clase === 'monto' && f.datos.pieza.monto_usd === 300 && f.datos.pieza.destino_sugerido === 'BINANCE',
      '"Pedido USDT / 300$" es un PEDAZO de pedido: monto 300$, Binance', '-> ' + JSON.stringify(f.datos.pieza));
  p = correr(MONTO, CON());
  chk(p.pasa && !p.envios.length, 'solo (sin la cuenta al lado) no manda nada todavia');
  // el monto primero y la billetera despues
  p = correr(BIN, CON({ recientes: [fila(MONTO)] }));
  let t = previa(p);
  chk(/📦 PEDIDO \(junté 2 mensajes\) → iría a BINANCE, en 2 mensajes:/.test(t) && t.indexOf('— 1 —' + SALTO + BILL + SALTO + '— 2 —' + SALTO + '300' + SALTO + 'CLIENTE PRUEBA' + SALTO + '291') !== -1 && !/Sin monto/.test(t),
      'monto + billetera (en 2 mensajes): UN pedido a BINANCE (300 → 291)', '-> ' + JSON.stringify(t));
  // la billetera primero (sale "sin monto") y el monto despues (sale el pedido entero)
  p = correr(BIN, CON());
  chk(/Sin monto/.test(previa(p)), 'la billetera sola: sale "sin monto" (como antes)');
  p = correr(MONTO, CON({ recientes: [fila(BIN)] }));
  t = previa(p);
  chk(/junté 2 mensajes; completa el de las \d\d:\d\d\) → iría a BINANCE/.test(t) && t.indexOf('300' + SALTO + 'CLIENTE PRUEBA' + SALTO + '291') !== -1 && !/Sin monto/.test(t), 'billetera + monto despues: sale el pedido entero (y dice que completa el de antes)', '-> ' + JSON.stringify(t));
  // tres mensajes: billetera, correo y monto
  const SOLO_BILL = BILL, CORREO = 'prueba.cliente@example.com', CINCUENTA = '50$';
  chk((entender(CORREO).datos.pieza || {}).clase === 'correo', 'un correo solo es un pedazo (correo)');
  p = correr(CINCUENTA, CON({ recientes: [fila(SOLO_BILL), fila(CORREO)] }));
  t = previa(p);
  chk(/junté 3 mensajes; completa el de las \d\d:\d\d\) → iría a BINANCE/.test(t) && t.indexOf('50' + SALTO + 'CLIENTE PRUEBA' + SALTO + '48.50') !== -1 && t.indexOf('— 1 —' + SALTO + BILL + SALTO) !== -1
      && /también mandó correo: no se pega/.test(t), 'billetera + correo + monto (3 mensajes): UN pedido a BINANCE (se pega solo la billetera)', '-> ' + JSON.stringify(t));
  // correo + monto: el pais lo pone el monto ("USDT")
  p = correr('USDT 120$', CON({ recientes: [fila(CORREO)] }));
  chk(/junté 2 mensajes\) → iría a BINANCE/.test(previa(p)), 'correo + "USDT 120$": a BINANCE', '-> ' + JSON.stringify(previa(p)));
  p = correr('120$', CON({ recientes: [fila(CORREO)] }));
  chk(/no sé si es Zelle o Binance/.test(previa(p)) && /¿Este pedido es para Zelle o para Binance\?/.test(previa(p)), 'correo + "120$" (sin decir Binance ni Zelle): pregunta si es Zelle o Binance', '-> ' + JSON.stringify(previa(p)));
  // lo que NO se junta
  const lejos = fila(MONTO); lejos.fecha_mensaje = new Date(Date.parse(lejos.fecha_mensaje) - 5 * 60000).toISOString();
  chk(/Sin monto/.test(previa(correr(BIN, CON({ recientes: [lejos] })))), 'con mas de 3 minutos entre uno y otro: no se juntan');
  chk(/Sin monto/.test(previa(correr(BIN, CON({ recientes: [fila(MONTO, { numero: '593990000003' })] })))), 'el monto que escribe la OPERADORA no se junta con la cuenta del cliente');
  const VE_COMPLETA = ['Banco de Venezuela', '01020000000000000001', 'Maria Prueba', 'CI 10000001', '100$'].join(SALTO);
  p = correr(MONTO, CON({ recientes: [fila(VE_COMPLETA)] }));
  chk(!p.envios.length, 'un monto despues de una cuenta que YA traia su monto: no se junta (nada que completar)');
  // dos cuentas, cada una con su monto: no se cruzan
  const c1 = fila(BIN), m1 = fila(MONTO), c2 = fila(['Zelle', 'otra.persona@example.com', 'Ana Prueba'].join(SALTO));
  p = correr(MONTO, CON({ recientes: [c1, m1, c2] }));
  t = previa(p);
  chk(/→ iría a ZELLE/.test(t) && t.indexOf('otra.persona@example.com') !== -1 && t.indexOf(BILL) === -1, 'cuenta1 + monto1 + cuenta2 + monto2: el 2do monto va con la 2da cuenta', '-> ' + JSON.stringify(t));
  p = correr(VE_COMPLETA.replace('100$', ''), CON({ recientes: [c1, m1] }));
  chk(/Sin monto/.test(previa(p)) && !/junté/.test(previa(p)), 'un monto ya usado no se vuelve a usar para otra cuenta', '-> ' + JSON.stringify(previa(p)));
  // los pedazos que no son pedazos
  for (const no of ['De casualidad le queda para 300$ en USDT?', 'Voy a pasar retiro por 300$', 'ya te pague 300$', 'Buenos dias', 'Solo falta 238$', 'quedan 50$ pendientes']){
    chk(!(entender(no).datos || {}).pieza, '"' + no + '" no es un pedazo de pedido');
  }
  // en modo REAL el pedido juntado sigue siendo solo vista previa
  p = correr(BIN, CON({ modo: 'real', recientes: [fila(MONTO)] }));
  chk(p.envios.length === 1 && p.envios[0].jid === AVISOS && /junté 2 mensajes/.test(p.envios[0].texto), 'en modo REAL el pedido juntado sigue siendo solo vista previa en avisos',
      '-> ' + JSON.stringify(p.envios.map(e => [e.etapa, e.jid])));
  // un saludo editado no dispara nada (ahora "Retiros Recientes" tambien trae las filas 'otro')
  p = real('', { recientes: [Object.assign(fila('Buenos dias'), { mensaje_id: 'SALUDO1' })], extra: { mensaje: { secretEncryptedMessage: { targetMessageKey: { id: 'SALUDO1' } } } } });
  chk(!p.envios.length, 'editar un saludo sigue sin disparar nada');
}

console.log('');
console.log('=== 22) PROTOCOLO DE PEDIDOS (27/11): BINANCE y ZELLE en 2 mensajes con los precios de la hoja, RST/CUENTA y Venezuela de 20 digitos ===');
{
  const PAISES = ['BINANCE', 'ZELLE', 'VENEZUELA', 'BANESCO', 'COLOMBIA'].map((nombre, i) => ({ grupo_jid: '1203630000000004' + String(10 + i) + '@g.us', nombre, tipo: 'destino', activo: true }));
  const CON = extra => Object.assign({ destinos: DESTINOS.concat(PAISES) }, extra || {});
  const previa = q => (q.envios.find(e => /📦 PEDIDO/.test(e.texto || '')) || {}).texto || '';
  const T0 = new Date(ABIERTO).getTime();
  const reciente = (tipo, extra) => Object.assign({ id: 900 + (++n), mensaje_id: 'REC' + n, tipo, autor_rol: 'cliente', autor_numero: '593990000001',
    fecha_mensaje: new Date(T0 - 5 * 60000).toISOString(), estado: 'visto', datos: {} }, extra || {});
  // como paga el cliente, anotado a mano por Kelvin en grupos_mayor.forma_pago
  const MANUAL = forma => ({ grupo: Object.assign({}, GRUPO, { forma_pago: forma }) });
  // lo que escribio la operadora en los grupos de paises ("NOMBRE / RST")
  const VISTA = (cabecera, forma) => ({ id: 950 + (++n), mensaje_id: 'EQ' + n, tipo: 'beneficiario', autor_rol: 'operadora', fecha_mensaje: new Date(T0 - 86400000).toISOString(), datos: { cabecera, forma_pago: forma } });
  const TRC = 'TQn9Y2khEsLJW1ChVWFMSMeRDow5KcbLSE', BEP = '0x' + 'ab12'.repeat(10), CORREO = 'prueba.cliente@example.com';

  // ---------- BINANCE ----------
  let p = correr(['Binance TRC20', TRC, '150$'].join(SALTO), CON(MANUAL('rst')));
  let t = previa(p);
  console.log('     ' + t.split(SALTO).join(SALTO + '     '));
  chk(t.indexOf('→ iría a BINANCE, en 2 mensajes:' + SALTO + '— 1 —' + SALTO + TRC + SALTO + '— 2 —' + SALTO + '150' + SALTO + 'CLIENTE PRUEBA' + SALTO + '145.50') !== -1,
      'BINANCE con RST: 1) solo la billetera  2) 150 / NOMBRE / 145.50 (3% RST de la hoja)', '-> ' + JSON.stringify(t));
  chk(/Paga con RST \(lo anotó Kelvin en grupos_mayor\) → 3% \(RST, de la hoja de tasas\)/.test(t), '...y dice con que precio lo calculo y por que');
  t = previa(correr(['Binance TRC20', TRC, '150$'].join(SALTO), CON(MANUAL('cuenta'))));
  chk(t.indexOf('150' + SALTO + 'CLIENTE PRUEBA' + SALTO + '143.25') !== -1 && /Paga con CUENTA \(lo anotó Kelvin en grupos_mayor\) → 4.5% \(por cuenta/.test(t), 'si paga por CUENTA: 4.5% → 143.25', '-> ' + JSON.stringify(t));
  t = previa(correr(['Binance TRC20', TRC, '150$'].join(SALTO), CON()));
  chk(t.indexOf('145.50') !== -1 && /No sé si paga con RST o por cuenta: lo calculé con el precio RST/.test(t) && /Por cuenta sería 4.5%: 143.25/.test(t), 'si no se sabe: lo calcula con RST y dice cuanto seria por cuenta', '-> ' + JSON.stringify(t));
  // los dos montos que escribe el cliente (caso real: "150$ ... 145.5$"): de ahi sale que calculo con el precio RST
  t = previa(correr(['Pedido USDT', '150$', 'Cliente', '145.5$', 'BINANCE', TRC].join(SALTO), CON()));
  chk(t.indexOf('150' + SALTO + 'CLIENTE PRUEBA' + SALTO + '145.50') !== -1 && !/⚠️/.test(t) && /Paga con RST \(por la tasa que usó: 3%\)/.test(t),
      'con los dos montos (150 y 145.5): sale que es RST por el % que uso, y cuadra con la hoja', '-> ' + JSON.stringify(t));
  t = previa(correr(['Pedido USDT', '150$', '143.25$', 'BINANCE', TRC].join(SALTO), CON()));
  chk(/Paga con CUENTA \(por la tasa que usó: 4.5%\)/.test(t), '150 y 143.25: es por CUENTA (4.5%)', '-> ' + JSON.stringify(t));
  t = previa(correr(['Pedido USDT', '150$', '140$', 'BINANCE', TRC].join(SALTO), CON()));
  chk(t.indexOf('150' + SALTO + 'CLIENTE PRUEBA' + SALTO + '140') !== -1 && /⚠️ El cliente puso 150 → 140, pero con el precio RST \(3%\) sería 150 → 145.50/.test(t), 'si los dos montos no cuadran con la hoja: los usa y avisa', '-> ' + JSON.stringify(t));
  // prioridad: BEP20 > TRC20 > correo > telefono > ID
  t = previa(correr(['Binance', TRC, BEP, CORREO, '200$'].join(SALTO), CON()));
  chk(t.indexOf('— 1 —' + SALTO + BEP + SALTO + '— 2 —' + SALTO + 'BEP20' + SALTO + '— 3 —' + SALTO + '200' + SALTO + 'CLIENTE PRUEBA' + SALTO + '194') !== -1,
      'BEP20 + TRC20 + correo: gana la BEP20 y va otro mensaje que dice "BEP20"', '-> ' + JSON.stringify(t));
  chk(/también mandó TRC20 y correo: no se pega/.test(t), '...y avisa lo que no se pega');
  t = previa(correr(['Binance', CORREO, TRC, '200$'].join(SALTO), CON()));
  chk(t.indexOf('— 1 —' + SALTO + TRC + SALTO + '— 2 —') !== -1, 'TRC20 + correo: gana la TRC20 (aunque el correo venga primero)');
  t = previa(correr(['Binance', CORREO, '200$'].join(SALTO), CON()));
  chk(t.indexOf('— 1 —' + SALTO + CORREO + SALTO + '— 2 —') !== -1, 'solo correo: se pega el correo');
  t = previa(correr(['Binance', 'ID: 475000001', '200$'].join(SALTO), CON()));
  chk(t.indexOf('— 1 —' + SALTO + '475000001' + SALTO + '— 2 —') !== -1, 'solo ID de Binance: se pega el ID', '-> ' + JSON.stringify(t));
  t = previa(correr(['Binance TRC20', TRC, '1500$'].join(SALTO), CON(Object.assign({ tasas: CSV_TASAS.replace('TetherUS,4.5,3.5,,Prueba,50,,,3,', 'TetherUS,4.5,3.5,,Prueba,50,,,3,2.5') }, MANUAL('rst')))));
  chk(t.indexOf('1500' + SALTO + 'CLIENTE PRUEBA' + SALTO + '1462.50') !== -1 && /\$1,000\+/.test(t), '$1,000+ con la columna "Margen Mayor 1000" llena: usa ese precio (2.5%)', '-> ' + JSON.stringify(t));
  t = previa(correr(['Binance TRC20', TRC, '150$'].join(SALTO), CON({ sinTasas: true })));
  chk(t.indexOf('150' + SALTO + 'CLIENTE PRUEBA' + SALTO + '¿?') !== -1 && /No pude leer el precio en la hoja de tasas/.test(t), 'si no se pudo leer la hoja: lo dice (no inventa el monto)', '-> ' + JSON.stringify(t));
  // el % es el MISMO que calcula la app con src/motor.js
  const fila0 = CSV_TASAS.split(SALTO)[3].split(',');
  const usdt = { nombre: 'USDT', codigo: 'USDT', tasaProveedorEnvio: 1, margenEnvio: 5, tasaProveedorRecibo: 1, margenRecibo: 5, margenEnvioMayor: 4.5, margenReciboMayor: 3.5, margenMayorRST: Number(fila0[16]), margenMayorVolumen: null };
  chk(Math.abs(150 * motor.calcularTasaEnvio(usdt, 'mayor_rst') - 145.5) < 0.001 && Math.abs(150 * motor.calcularTasaEnvio(usdt, 'mayor') - 143.25) < 0.001, 'los precios son los de la app (src/motor.js): RST 145.50, por cuenta 143.25');
  chk(code('Decidir Publicacion').includes(motorSinExport.slice(0, 2000)), '"Decidir Publicacion" trae el motor de la app tal cual (src/motor.js)');

  // ---------- ZELLE ----------
  const ZELLE = ['Zelle', 'Titular: Empresa Prueba C.A', 'Correo: pagos@example.com', 'Monto: 240$', 'Descripción: PAGO FACTURA'].join(SALTO);
  t = previa(correr(ZELLE, CON(MANUAL('rst'))));
  console.log('     ' + t.split(SALTO).join(SALTO + '     '));
  chk(t.indexOf('→ iría a ZELLE, en 2 mensajes:' + SALTO + '— 1 —' + SALTO + ZELLE + SALTO + '— 2 —' + SALTO + '247.20' + SALTO + 'CLIENTE PRUEBA' + SALTO + '240') !== -1,
      'ZELLE: 1) los datos tal cual (con la descripcion)  2) 247.20 / NOMBRE / 240 (240 + 3%)', '-> ' + JSON.stringify(t));
  t = previa(correr(ZELLE.replace('Monto: 240$', 'Monto: 2000$') + SALTO + '2040$', CON(MANUAL('rst'))));
  chk(t.indexOf('2040' + SALTO + 'CLIENTE PRUEBA' + SALTO + '2000') !== -1 && /sería 2060 → 2000/.test(t), 'ZELLE con los dos montos (2040 y 2000): usa los del cliente y avisa que con la hoja (3%) seria 2060', '-> ' + JSON.stringify(t));

  // ---------- la 2da linea: RST o CUENTA (los demas paises) ----------
  // 1) por la TASA que uso (hoja de prueba: Venezuela 1067; RST 4.5% = 1018,99; cuenta 5.5% = 1008,32; $1,000+ 4% = 1024,32)
  const VE = (montos) => ['Banco de Venezuela', '01020000000000000001', 'Maria Prueba', 'CI 10000001'].concat(montos).join(SALTO);
  t = previa(correr(VE(['100$', 'Bs 101.899']), CON()));
  console.log('     ' + t.split(SALTO).join(SALTO + '     '));
  chk(t.indexOf('CLIENTE PRUEBA' + SALTO + 'RST' + SALTO + SALTO + 'Banco de Venezuela') !== -1 && /ℹ️ RST: por la tasa que usó: 1019/.test(t), '100$ = Bs 101.899 (calculó a 1019 = la tasa RST): 2da linea "RST"', '-> ' + JSON.stringify(t));
  t = previa(correr(VE(['100$', 'Bs 100.832']), CON()));
  chk(t.indexOf('CLIENTE PRUEBA' + SALTO + 'CUENTA' + SALTO) !== -1, '100$ = Bs 100.832 (la tasa de cuenta): "CUENTA"', '-> ' + JSON.stringify(t));
  t = previa(correr(VE(['1.000$', 'Bs 1.024.320']), CON()));
  chk(t.indexOf('CLIENTE PRUEBA' + SALTO + 'RST' + SALTO) !== -1 && /la de \$1,000\+/.test(t), '1.000$ con la tasa de $1,000+: "RST" (es un precio RST)', '-> ' + JSON.stringify(t));
  t = previa(correr(VE(['100$', 'Bs 99.000']), CON()));
  chk(t.indexOf('RST o CUENTA (?)') !== -1 && /⚠️ Calculó a 990: no cuadra con la tasa RST \(1019\) ni con la de cuenta \(1008,3\)/.test(t), 'calculó a 990 (ninguna): no adivina y avisa con los numeros', '-> ' + JSON.stringify(t));
  // 2) lo que anoto Kelvin, cuando el pedido trae un solo monto
  t = previa(correr(VE(['100$']), CON(MANUAL('cuenta'))));
  chk(t.indexOf('CLIENTE PRUEBA' + SALTO + 'CUENTA' + SALTO) !== -1 && /lo anotó Kelvin/.test(t), 'un solo monto y Kelvin anoto "cuenta": "CUENTA"', '-> ' + JSON.stringify(t));
  // 3) como lo pasa siempre la operadora ("NOMBRE / RST" en los grupos de paises)
  const VISTAS_RST = { vistas: [VISTA('cliente pru', 'RST'), VISTA('cliente prueba', 'RST'), VISTA('cliente', 'RST')] };
  t = previa(correr(VE(['100$']), CON(VISTAS_RST)));
  chk(t.indexOf('CLIENTE PRUEBA' + SALTO + 'RST' + SALTO) !== -1 && /así lo pasa siempre la operadora \(3 de 3\)/.test(t), 'un solo monto y la operadora siempre le pone RST: "RST"', '-> ' + JSON.stringify(t));
  t = previa(correr(VE(['100$']), CON({ vistas: [VISTA('cliente pru', 'RST'), VISTA('cliente pru', 'CUENTA')] })));
  chk(t.indexOf('RST o CUENTA (?)') !== -1, 'si la operadora a veces pone RST y a veces CUENTA: no adivina');
  t = previa(correr(VE(['100$']), CON({ vistas: [VISTA('maria lopez', 'CUENTA'), VISTA('pedro', 'CUENTA')] })));
  chk(t.indexOf('RST o CUENTA (?)') !== -1, 'lo de OTROS clientes no cuenta');
  t = previa(correr(VE(['100$']), CON(Object.assign({}, VISTAS_RST, MANUAL('cuenta')))));
  chk(t.indexOf('CLIENTE PRUEBA' + SALTO + 'CUENTA' + SALTO) !== -1, 'lo que anoto Kelvin manda sobre lo que aprendio de la operadora');
  t = previa(correr(VE(['100$', 'Bs 100.832']), CON(VISTAS_RST)));
  chk(t.indexOf('CLIENTE PRUEBA' + SALTO + 'CUENTA' + SALTO) !== -1 && /⚠️ Calculó con el precio CUENTA, pero normalmente paga RST/.test(t), 'la tasa manda, pero si no es lo de siempre lo avisa', '-> ' + JSON.stringify(t));
  // Colombia: en la hoja la RST y la de cuenta son iguales: la tasa no dice nada; manda lo de la operadora
  const CO = ['Nequi 3000000001', 'Pedro Prueba', '100$', '327.360 cop'].join(SALTO);
  // Regla 1.5 (Kelvin, 30/11): Colombia en la hoja solo tiene "Margen Envio Mayor" -> es POR CUENTA, sin preguntar
  t = previa(correr(CO, CON()));
  chk(t.indexOf('CLIENTE PRUEBA' + SALTO + 'CUENTA' + SALTO) !== -1 && /solo tiene precio por cuenta \(regla 1\.5\)/.test(t), 'Colombia (solo "Margen Envio Mayor" en la hoja): CUENTA, sin preguntar (regla 1.5)', '-> ' + JSON.stringify(t));
  chk(previa(correr(CO, CON(VISTAS_RST))).indexOf('CLIENTE PRUEBA' + SALTO + 'CUENTA' + SALTO) !== -1, '...aunque la operadora lo haya pasado como RST');
  chk(previa(correr(VE(['100$']), CON())).indexOf('RST o CUENTA (?)') !== -1, 'Venezuela (tiene "Margen Mayor X RST"): sigue averiguando');
  // lo que aprende el lector de los grupos de paises
  const PAIS = { tipo: 'destino', nombre: 'VENEZUELA', grupo_jid: '120363000000000009@g.us', operadora_whatsapp: '593990000003' };
  let f = entender(['ROSA PR', 'RST', '', 'Banco de Venezuela', '01020000000000000001', 'Maria Prueba', '100$'].join(SALTO), { numero: '593990000003' }, PAIS);
  chk(f.datos.cabecera === 'rosa pr' && f.datos.forma_pago === 'RST', 'la operadora pasa "ROSA PR / RST" en VENEZUELA: se guarda la cabecera y la forma de pago', '-> ' + JSON.stringify([f.datos.cabecera, f.datos.forma_pago]));
  chk(entender(['MARÍA ÁVILA', 'EST', '', '01020000000000000001'].join(SALTO), { numero: '593990000003' }, PAIS).datos.forma_pago === 'RST', '"EST" (error de tipeo) = RST; y sin acentos ("maria avila")');
  chk(entender(['JOSE PRUEBA', 'Cuenta', '', '01020000000000000001'].join(SALTO), { numero: '593990000003' }, PAIS).datos.forma_pago === 'CUENTA', '"Cuenta" = CUENTA');
  chk(!entender(['ROSA PR', 'RST', 'Código: 5478', 'Teléfono: 0990000004'].join(SALTO), { numero: '593990000003' }, BANCO_GRUPO).datos.cabecera, 'en un grupo de BANCO (Pichincha) no se toma como cabecera de pedido');
  chk(!entender(['01020000000000000001', 'RST'].join(SALTO), { numero: '593990000003' }, PAIS).datos.cabecera, 'si el 1er renglon tiene numeros, no es un nombre');

  // ---------- VENEZUELA: cuentas de 20 digitos ----------
  t = previa(correr(['Banco de Venezuela', '0102 05182300 0007 2054', 'Maria Prueba', 'CI 10000001', '100$'].join(SALTO), CON()));
  chk(/→ iría a VENEZUELA:/.test(t) && !/dígitos/.test(t), 'cuenta con espacios donde caigan ("0102 05182300 0007 2054"): se lee como UNA cuenta de 20', '-> ' + JSON.stringify(t));
  t = previa(correr(['Banco de Venezuela', '0102000000000000001', 'Maria Prueba', 'CI 10000001', '100$'].join(SALTO), CON()));
  chk(/La cuenta de Venezuela tiene 19 dígitos \(deben ser 20\)/.test(t), 'cuenta de 19 digitos: avisa que deben ser 20', '-> ' + JSON.stringify(t));
  t = previa(correr(['0102000000000000001', 'Maria Prueba', 'CI 10000001', '100$'].join(SALTO), CON()));
  chk(/→ iría a VENEZUELA:/.test(t) && /19 dígitos/.test(t), '...aunque no diga el banco: es de Venezuela y le faltan digitos', '-> ' + JSON.stringify(t));
  t = previa(correr(['Pago movil', '0102', '04140000001', 'V-10000001', 'Maria Prueba', '50$'].join(SALTO), CON()));
  chk(/→ iría a VENEZUELA:/.test(t) && !/⚠️/.test(t), 'Pago Movil: por ahora SI se acepta (Kelvin, 27/11) y va a VENEZUELA', '-> ' + JSON.stringify(t));
  chk(/→ iría a BANESCO:/.test(previa(correr(['01340000000000000002', 'Jose Prueba', 'V-10000002', '$100'].join(SALTO), CON()))), 'Banesco (0134) sigue yendo a BANESCO');
}

console.log('');
console.log('=== 23) SALDO DEL CLIENTE (Parte B, 27/11): pago + pedidos / pedidos + pago, la foto del pago leida con IA ===');
{
  const PAISES = ['BINANCE', 'ZELLE', 'VENEZUELA'].map((nombre, i) => ({ grupo_jid: '1203630000000005' + String(10 + i) + '@g.us', nombre, tipo: 'destino', activo: true }));
  const RST_CLIENTE = { grupo: Object.assign({}, GRUPO, { forma_pago: 'rst' }) };
  const CON = extra => Object.assign({ destinos: DESTINOS.concat(PAISES) }, RST_CLIENTE, extra || {});
  const T0 = new Date(ABIERTO).getTime();
  const hora = min => new Date(T0 - min * 60000).toISOString();
  const mov = (tipo, monto, detalle, min) => ({ id: 800 + (++n), fecha: hora(min || 30), tipo, forma: 'rst', monto_usd: monto, detalle, mensaje_id: 'M' + n });
  const SALDO = (hoy, corrido) => ({ saldo: { grupo_jid: GRUPO.grupo_jid, saldo_corrido: corrido === undefined ? 0 : corrido, hoy } });
  const vistaDe = q => (q.envios[0] || {}).texto || '';
  const movs = q => q.envios.flatMap(e => e.movimientos || []);
  const TRC = 'TQn9Y2khEsLJW1ChVWFMSMeRDow5KcbLSE';
  const PEDIDO = ['Binance TRC20', TRC, '150$'].join(SALTO);
  const PICH = ['Pichincha código: 5478', 'Teléfono: 0990000004', 'Monto: $200'].join(SALTO);

  // pedido sin haber pagado nada hoy -> espera su pago
  let p = correr(PEDIDO, CON(SALDO([])));
  let t = vistaDe(p);
  console.log('     ' + t.split(SALTO).slice(-5).join(SALTO + '     '));
  chk(/⏳ Pedido esperando su pago: BINANCE 150 → 145.50 = 150\$/.test(t) && /💰 Hoy: pagó 0\$ · pidió 150\$ → le faltan 150\$/.test(t) && /sticker "Esperando su pago para procesar"/.test(t),
      'pedido sin pago: "⏳ esperando su pago", le faltan 150$ y el sticker (vista previa)', '-> ' + JSON.stringify(t.split(SALTO).slice(-4)));
  const m1 = movs(p);
  chk(m1.length === 1 && m1[0].tipo === 'pedido' && m1[0].monto_usd === 150 && m1[0].forma === 'rst' && m1[0].grupo_jid === GRUPO.grupo_jid && /:pedido:0$/.test(m1[0].clave) && m1[0].dia,
      '...y se anota el pedido (150$, rst) para el saldo', '-> ' + JSON.stringify(m1));
  // en modo REAL tambien (el pedido sale solo como vista previa: ahi tienen que ir los movimientos)
  p = correr(PEDIDO, CON(Object.assign({ modo: 'real' }, SALDO([]))));
  chk(movs(p).length === 1 && movs(p)[0].tipo === 'pedido', 'en modo REAL el pedido tambien se anota (va con la vista previa)', '-> ' + JSON.stringify(p.envios.map(e => [e.etapa, (e.movimientos || []).length])));
  // pago primero y despues el pedido
  t = vistaDe(correr(PEDIDO, CON(SALDO([mov('pago', 200, 'RST Pichincha')]))));
  chk(/✅ Pedido pagado: BINANCE/.test(t) && /pagó 200\$ · pidió 150\$ → le sobran 50\$/.test(t) && !/sticker "Esperando/.test(t), 'pago + pedido: "✅ pagado", le sobran 50$', '-> ' + JSON.stringify(t.split(SALTO).slice(-3)));
  // el pedido primero y despues el pago (RST)
  p = correr(PICH, CON(SALDO([mov('pedido', 150, 'BINANCE 150 → 145.50', 20)])));
  t = vistaDe(p);
  chk(/✅ Con este pago ya pasarían: BINANCE 150 → 145.50 \(\d\d:\d\d, 150\$\)/.test(t) && /💵 Pago: 200\$ \(RST Pichincha\)/.test(t) && /le sobran 50\$/.test(t),
      'pedido + pago: con el RST ya pasaría el pedido que esperaba', '-> ' + JSON.stringify(t.split(SALTO).slice(-4)));
  chk(movs(p).length === 1 && movs(p)[0].tipo === 'pago' && movs(p)[0].forma === 'rst' && movs(p)[0].monto_usd === 200, '...y el RST se anota como pago (cuenta apenas llega)');
  // un pago que no alcanza
  t = vistaDe(correr(PICH, CON(SALDO([mov('pedido', 500, 'VENEZUELA', 20)]))));
  chk(!/ya pasarían/.test(t) && /le faltan 300\$/.test(t), 'si el pago no alcanza: no libera nada y dice cuanto falta', '-> ' + JSON.stringify(t.split(SALTO).slice(-3)));
  // un RST sin pedidos de por medio: se anota callado (en real no manda un aviso de mas)
  p = correr(PICH, CON(Object.assign({ modo: 'real' }, SALDO([]))));
  chk(!p.envios.some(e => e.jid === AVISOS) && movs(p).length === 1, 'un RST sin pedidos: se anota el pago pero no sale ningun aviso de saldo');
  // dos RST en el mismo mensaje: dos pagos, cada uno con su clave
  p = correr([PICH, '', 'Guayaquil C1: 2403 C2: 2790 Teléfono: 0990000005 Monto: 100$'].join(SALTO), CON(SALDO([])));
  const m2 = movs(p);
  chk(m2.length === 2 && m2[0].clave !== m2[1].clave && m2.reduce((a, m) => a + m.monto_usd, 0) === 300, 'dos RST en un mensaje: dos pagos con claves distintas', '-> ' + JSON.stringify(m2.map(m => [m.clave, m.monto_usd])));
  // corrido
  t = vistaDe(correr(PEDIDO, CON(SALDO([], 100))));
  chk(/corrido: -50\$/.test(t), 'el corrido suma lo de antes: +100 a favor - 150 del pedido = -50$', '-> ' + JSON.stringify(t.split(SALTO).slice(-2)));
  t = vistaDe(correr(PEDIDO, CON(SALDO([mov('ajuste', -40, 'saldo inicial')]))));
  chk(/pagó -40\$ · pidió 150\$ → le faltan 190\$/.test(t) || /le faltan 190\$/.test(t), 'un ajuste de Kelvin (debe 40) cuenta en el saldo del dia', '-> ' + JSON.stringify(t.split(SALTO).slice(-2)));
  // pedido de Venezuela con solo Bs: se pasa a $ con la tasa RST de la hoja (1018,985)
  p = correr(['Banco de Venezuela', '01020000000000000001', 'Maria Prueba', 'CI 10000001', 'Bs 101.898,50'].join(SALTO), CON(SALDO([])));
  chk(movs(p).length === 1 && Math.abs(movs(p)[0].monto_usd - 100) < 0.01 && /convertido/.test(movs(p)[0].detalle), 'pedido solo en Bs: se anota en $ con la tasa (Bs 101.898,50 / 1018,985 = 100$)', '-> ' + JSON.stringify(movs(p)));
  // 30/11: pedido reenviado agregando Bs (misma cuenta y mismo monto en $, antes sin forma) -> no se suma dos veces
  const movSinForma = { id: 899, fecha: hora(62), tipo: 'pedido', forma: null, monto_usd: 90, detalle: 'VENEZUELA ··7298', mensaje_id: 'M899' };
  p = correr(['Tipo de cuenta: VES', '01020000000000007298', 'V10000002', 'Cliente Prueba', '90 dolares', '91966 bolívares'].join(SALTO), CON(SALDO([movSinForma])));
  chk(movs(p).length === 0 && /no se sumó dos veces/.test(vistaDe(p)), 'pedido reenviado 1h despues solo agregando Bs (misma cuenta y 90$): no duplica el saldo', '-> movs=' + movs(p).length + ' txt=' + JSON.stringify(vistaDe(p).slice(-120)));
  // segundo pedido legitimo 2h despues a la misma cuenta cuando el primero ya tenia forma -> si se anota
  const movConForma = { id: 900, fecha: hora(120), tipo: 'pedido', forma: 'rst', monto_usd: 90, detalle: 'VENEZUELA ··7298', mensaje_id: 'M900' };
  p = correr(['Tipo de cuenta: VES', '01020000000000007298', 'V10000002', 'Cliente Prueba', '90 dolares', '91966 bolívares'].join(SALTO), CON(SALDO([movConForma])));
  chk(movs(p).length === 1 && movs(p)[0].monto_usd === 90, 'segundo pedido legitimo 2h despues a la misma cuenta (primero ya completo): si se anota', '-> ' + JSON.stringify(movs(p)));
  // si la tabla todavia no esta
  t = vistaDe(correr(PEDIDO, CON({ saldo: { error: 'relation "saldo_mayor" does not exist' } })));
  chk(/No pude leer los saldos/.test(t), 'si no hay tabla de saldos todavia: lo dice');

  // ---------- la FOTO del pago (leida con IA) ----------
  const FOTO = (extra) => Object.assign({ extra: { imagen: true } }, extra);
  p = correr('', CON(Object.assign(FOTO({ foto: { tipo: 'comprobante', monto: '300,00', moneda: 'USD', banco: 'Banco Pichincha', referencia: '123456' } }), SALDO([mov('pedido', 250, 'ZELLE 257.50 → 250', 15)]))));
  t = vistaDe(p);
  console.log('     ' + t.split(SALTO).slice(-4).join(SALTO + '     '));
  chk(p.pasa && movs(p).length === 1 && movs(p)[0].tipo === 'pago' && movs(p)[0].forma === 'cuenta' && movs(p)[0].monto_usd === 300 && /Banco Pichincha ref 123456/.test(movs(p)[0].detalle),
      'foto de un comprobante de 300,00 USD: se anota como pago por CUENTA', '-> ' + JSON.stringify(movs(p)));
  chk(/✅ Con este pago ya pasarían: ZELLE/.test(t) && /💵 Pago: 300\$ \(foto de pago/.test(t), '...y libera el pedido que esperaba');
  t = vistaDe(correr('', CON(Object.assign(FOTO({ foto: { tipo: 'comprobante', monto: 300, moneda: 'USD', banco: 'no visible', referencia: 'no visible' } }), SALDO([])))));
  chk(/💵 Pago: 300\$ \(foto de pago\)/.test(t), 'foto de pago sin pedidos: igual se muestra el pago (y "no visible" no se escribe)', '-> ' + JSON.stringify(t));
  t = vistaDe(correr('', CON(Object.assign(FOTO({ foto: { tipo: 'comprobante', monto: '500.000', moneda: 'VES' } }), SALDO([])))));
  chk(/💱 Pago en VES: 500\.000 VES/.test(t), 'foto de un pago en bolivares: se pasa a $ con la tasa de recibo mayor (08/12) y se recuerda por si es un recibo a Ecuador', '-> ' + JSON.stringify(t));
  t = vistaDe(correr('', CON(Object.assign(FOTO({ foto: { tipo: 'cuenta' } }), SALDO([])))));
  chk(/parece los datos de una CUENTA/.test(t), 'foto con los datos de una cuenta: lo dice (pedido en foto)');
  chk(!correr('', CON(Object.assign(FOTO({ foto: { tipo: 'otra' } }), SALDO([])))).envios.length, 'foto de otra cosa: nada');
  chk(!correr('', CON(Object.assign(FOTO({}), SALDO([])))).envios.length, 'si la IA no leyo la foto: nada');
  chk(!correr('', Object.assign(FOTO({ extra: { imagen: true, numero: '593990000003' } }), CON(SALDO([])))).pasa, 'la foto que manda la OPERADORA no va a la IA');

  // "Armar Movimientos": uno por fila y sin repetir la clave
  const armar = new Function('$input', code('Armar Movimientos'));
  const filas = armar({ all: () => [{ json: { movimientos: [{ clave: 'A:pago:0' }, { clave: 'A:pago:1' }] } }, { json: { movimientos: [{ clave: 'A:pago:0' }] } }, { json: {} }] });
  chk(filas.length === 2 && filas[0].json.clave === 'A:pago:0', '"Armar Movimientos": una fila por movimiento, sin repetir la clave');
}

console.log('');
console.log('=== 24) CORTE DEL COBRADOR: "corte hasta aqui" en el grupo del banco (27/11) ===');
{
  const PICH = Object.assign({}, BANCO_GRUPO, { publicar: false });
  const COBRADOR = { numero: '593990000077' };
  const T = '2026-11-24T20:30:00Z';                    // 3:30 pm en Ecuador
  const corte = (texto, extra) => correr(texto, Object.assign({ grupo: PICH, extra: Object.assign({}, COBRADOR, (extra || {}).extra || {}) }, extra || {}));
  const evHora = { extra: {} };
  // la hora del mensaje: la del evento de prueba (messageTimestamp); el texto dice "Corte PICHINCHA hasta las H:MM am/pm"
  // Con 2 cobradores en el mismo banco: muestra el resultado de cada cobrador + Total corte
  let p = corte('corte hasta aqui', {
    corte: {
      cobrador: PICH.grupo_jid, n_rst: 18, total_usd: 4100, ultimo_corte: null,
      detalle: { cobradores: [{ cobrador: '593990000077', nombre: 'Carlos Prueba', n_rst: 12, total_usd: 2600 }, { cobrador: '593990000088', nombre: 'Pedro', n_rst: 6, total_usd: 1500 }] }
    }
  });
  let t = (p.envios[0] || {}).texto || '';
  console.log('     ' + t.split(SALTO).join(SALTO + '     '));
  chk(p.pasa && /➡️ a Alguien en PICHINCHA \(citando su mensaje\):\n✂️ Corte PICHINCHA hasta las \d{1,2}:\d\d (am|pm):\n• Carlos Prueba: 2600\$ \(12 RST\)\n• Pedro: 1500\$ \(6 RST\)\nTotal corte: 4100\$ \(18 RST\)/.test(t),
      'en ENSAYO con 2 cobradores: muestra cada cobrador y el Total corte del banco', '-> ' + JSON.stringify(t));
  const cs = p.envios.flatMap(e => e.cortes || []);
  chk(cs.length === 1 && cs[0].cobrador === '593990000077' && cs[0].grupo_jid === PICH.grupo_jid && cs[0].n_rst === 18 && cs[0].total_usd === 4100 && cs[0].mensaje_id && cs[0].hasta, '...y el corte se guarda con grupo_jid del banco', '-> ' + JSON.stringify(cs));
  p = corte('corte', { corte: { cobrador: PICH.grupo_jid, n_rst: 2, total_usd: 350.5, ultimo_corte: '2026-11-17T23:00:00Z', detalle: { cobradores: [{ cobrador: '593990000077', nombre: 'Carlos Prueba', n_rst: 2, total_usd: 350.5 }] } } });
  chk(/✂️ Corte PICHINCHA hasta las \d{1,2}:\d\d (am|pm) \(desde el corte del 17\/11 a las 6:00 pm\):\n• Carlos Prueba: 350\.50\$ \(2 RST\)\nTotal corte: 350\.50\$ \(2 RST\)/.test(p.envios[0].texto),
      'con 1 cobrador y corte anterior: muestra desde el corte anterior + cobrador + total', '-> ' + JSON.stringify(p.envios[0].texto));
  chk(/^🧪 ENSAYO — PICHINCHA\n/.test(p.envios[0].texto), 'el encabezado de la vista previa es el grupo del banco', '-> ' + JSON.stringify(p.envios[0].texto.split(SALTO)[0]));
  p = corte('dame el corte por favor', { corte: {} });
  chk(/ = 0\$: no hay cobros en este corte\.$/.test(p.envios[0].texto) && !p.envios.flatMap(e => e.cortes || []).length, 'sin nada cobrado hoy desde el ultimo corte: lo dice y no guarda corte vacio', '-> ' + JSON.stringify(p.envios[0].texto));
  p = corte('corte hasta aqui', { corte: { cobrador: PICH.grupo_jid, n_rst: 3, total_usd: 600 }, modo: 'real', grupo: Object.assign({}, PICH, { publicar: true }) });
  const b = p.envios.filter(e => e.jid === PICH.grupo_jid);
  chk(b.length === 1 && b[0].citar && /^✂️ Corte PICHINCHA hasta/.test(b[0].texto), 'en modo REAL (y el grupo con publicar): se le contesta en su grupo, citando su mensaje', '-> ' + JSON.stringify(p.envios.map(e => [e.jid, e.texto])));
  chk(p.envios.flatMap(e => e.cortes || []).length === 1, '...y tambien se guarda el corte');
  p = corte('corte hasta aqui', { corte: { error: 'relation "caja_consulta" does not exist' } });
  chk(p.envios.length === 1 && /no pude sacarlo/.test(p.envios[0].texto) && !p.envios.flatMap(e => e.cortes || []).length, 'si no esta la vista en Supabase: avisa y no guarda nada');
  // lo que NO es un corte
  chk(!corte('corte hasta aqui', { corte: { n_rst: 1, total_usd: 1 }, extra: { fromMe: true, numero: '' } }).envios.length, 'si lo escribe Kelvin: no es el corte de un cobrador');
  chk(!correr('corte hasta aqui', { corte: { n_rst: 1, total_usd: 1 } }).envios.some(e => /Corte /.test(e.texto || '')), 'en un grupo de CLIENTE no es un corte');
  chk(!corte('ya les paso el corte del dia de ayer completo con todos los detalles que pidieron hoy temprano', { corte: { n_rst: 1, total_usd: 1 } }).envios.length, 'un mensaje largo que dice "corte" no es el pedido de corte');
  // "Armar Corte": una fila por corte, sin repetir
  const armar = new Function('$input', code('Armar Corte'));
  chk(armar({ all: () => [{ json: { cortes: [{ mensaje_id: 'C1' }] } }, { json: { cortes: [{ mensaje_id: 'C1' }] } }, { json: {} }] }).length === 1, '"Armar Corte": una fila por corte, sin repetir');

  // ---------- "RECIBIDO": Kelvin o la operadora citan el corte del cobrador cuando les entrega el efectivo ----------
  const CORTE_CITADO = { clave: 'corte:CORTE1', cobrador: '593990000077', cobrador_nombre: 'Cobrador Prueba', n_rst: 18, total_usd: 4100, debe_entregar: 4100 };
  const KELVIN = { fromMe: true, numero: '', cita: 'CORTE1' }, OPERADORA = { numero: '593990000003', cita: 'CORTE1' };
  const recibido = (texto, quien, corteRow, extra) => correr(texto, Object.assign({ grupo: PICH, extra: quien, corte: corteRow }, extra || {}));
  const entregasDe = q => q.envios.flatMap(e => e.entregas || []);
  p = recibido('Recibido', KELVIN, CORTE_CITADO);
  t = (p.envios[0] || {}).texto || '';
  console.log('     ' + t.split(SALTO).join(SALTO + '     '));
  chk(/"💵 Recibido de Cobrador Prueba: 4100\$\. Queda en cero\."/.test(t), 'Kelvin cita el corte con "recibido": se anota el total del corte y queda en cero', '-> ' + JSON.stringify(t));
  let es = entregasDe(p);
  chk(es.length === 1 && es[0].cobrador === '593990000077' && es[0].monto_usd === 4100 && es[0].mensaje_id && /Kelvin/.test(es[0].nota), '...la entrega queda a nombre de ESE cobrador', '-> ' + JSON.stringify(es));
  p = recibido('recibido 4.000', OPERADORA, CORTE_CITADO);
  chk(/4000\$ \(el corte era de 4100\$\)\. Queda debiendo 100\$\./.test(p.envios[0].texto) && entregasDe(p)[0].monto_usd === 4000 && /operadora/.test(entregasDe(p)[0].nota),
      'la OPERADORA tambien puede: "recibido 4.000" -> queda debiendo 100$', '-> ' + JSON.stringify(p.envios[0].texto));
  p = recibido('recibido 4200', KELVIN, CORTE_CITADO);
  chk(/Entregó 100\$ de más\./.test(p.envios[0].texto), 'si entrega de mas: lo dice');
  p = recibido('recibido', KELVIN, Object.assign({}, CORTE_CITADO, { debe_entregar: 4300 }));
  chk(/Queda debiendo 200\$\./.test(p.envios[0].texto), 'si cobró algo mas despues del corte: queda debiendo eso', '-> ' + JSON.stringify(p.envios[0].texto));
  p = recibido('recibido', KELVIN, CORTE_CITADO, { modo: 'real', grupo: Object.assign({}, PICH, { publicar: true }) });
  chk(p.envios.filter(e => e.jid === PICH.grupo_jid && /^💵 Recibido de/.test(e.texto) && e.citar).length === 1 && entregasDe(p).length === 1, 'en modo REAL: lo contesta en el grupo, citando el "recibido", y guarda la entrega');
  // lo que NO es un "recibido" que cuenta
  p = recibido('recibido', KELVIN, {});
  chk(p.envios.length === 1 && /no encontré el corte que citó: hay que citar el mensaje "corte hasta aquí"/.test(p.envios[0].texto) && !entregasDe(p).length, 'citando otro mensaje (no un corte): avisa y no anota nada');
  p = recibido('recibido', KELVIN, { error: 'relation "caja_consulta" does not exist' });
  chk(/caja_consulta/.test(p.envios[0].texto) && !entregasDe(p).length, 'si no esta la vista en Supabase: avisa');
  chk(!recibido('recibido', { numero: '593990000077', cita: 'CORTE1' }, CORTE_CITADO).envios.length, 'si el "recibido" lo escribe el COBRADOR: no cuenta (solo Kelvin o la operadora)');
  // los numeros de grupos_mayor.operadores_caja (Kelvin, 27/11) tambien pueden confirmar; su "corte" no es el de un cobrador
  const PICH_OPS = Object.assign({}, PICH, { operadores_caja: '593990000088, 0990000099' });
  p = correr('recibido', { grupo: PICH_OPS, extra: { numero: '593990000099', cita: 'CORTE1' }, corte: CORTE_CITADO });
  chk(entregasDe(p).length === 1 && /Recibido de Cobrador Prueba/.test(p.envios[0].texto) && /Alguien/.test(entregasDe(p)[0].nota), 'un numero de operadores_caja (escrito 0990000099) tambien puede confirmar', '-> ' + JSON.stringify(entregasDe(p)));
  chk(!correr('recibido', { grupo: PICH_OPS, extra: { numero: '593990000055', cita: 'CORTE1' }, corte: CORTE_CITADO }).envios.length, 'un numero que no esta en la lista: no');
  chk(!correr('corte hasta aqui', { grupo: PICH_OPS, extra: { numero: '593990000088' }, corte: { n_rst: 1, total_usd: 10 } }).envios.length, 'si uno de operadores_caja escribe "corte": no es el corte de un cobrador');
  chk(!recibido('recibido', { fromMe: true, numero: '' }, CORTE_CITADO).envios.length, 'sin citar el corte: no cuenta');
  chk(!correr('recibido', { extra: KELVIN, corte: CORTE_CITADO }).envios.length, 'en un grupo de CLIENTE: no es un "recibido" de caja');
  const armarE = new Function('$input', code('Armar Entrega'));
  chk(armarE({ all: () => [{ json: { entregas: [{ mensaje_id: 'E1' }] } }, { json: { entregas: [{ mensaje_id: 'E1' }] } }] }).length === 1, '"Armar Entrega": una fila por entrega, sin repetir');
}

console.log('');
console.log('=== 25) REVISION DEL 27/11 (28/11): correo + monto -> ¿Binance o Zelle? (aprende), pedir el monto, "completa el de las..." ===');
{
  const PAISES = ['BINANCE', 'ZELLE', 'VENEZUELA'].map((nombre, i) => ({ grupo_jid: '1203630000000006' + String(10 + i) + '@g.us', nombre, tipo: 'destino', activo: true }));
  const CON = extra => Object.assign({ destinos: DESTINOS.concat(PAISES) }, extra || {});
  const previa = q => (q.envios.find(e => /📦 PEDIDO/.test(e.texto || '')) || {}).texto || '';
  const T0 = new Date(ABIERTO).getTime();
  const VISTA = caja => ({ id: 970 + (++n), mensaje_id: 'EQ' + n, tipo: 'otro', autor_rol: 'operadora', fecha_mensaje: new Date(T0 - 86400000).toISOString(), datos: { cabecera: 'cliente prueba', caja } });
  const CORREO_MONTO = ['pagos.prueba@example.com', 'Ana Prueba', '200$'].join(SALTO);

  // lo que aprende el lector en los grupos BINANCE / ZELLE: el 2do mensaje "150 / NOMBRE / 145.5"
  const GB = { tipo: 'destino', nombre: 'BINANCE', grupo_jid: PAISES[0].grupo_jid, operadora_whatsapp: '593990000003' };
  const GZ = { tipo: 'destino', nombre: 'ZELLE', grupo_jid: PAISES[1].grupo_jid, operadora_whatsapp: '593990000003' };
  const GV = { tipo: 'destino', nombre: 'VENEZUELA', grupo_jid: PAISES[2].grupo_jid, operadora_whatsapp: '593990000003' };
  let f = entender(['150', 'CLIENTE PRUEBA', '145.5'].join(SALTO), { numero: '593990000003' }, GB);
  chk(f.datos.cabecera === 'cliente prueba' && f.datos.caja === 'BINANCE', 'en BINANCE "150 / NOMBRE / 145.5": se guarda que ese cliente pide Binance', '-> ' + JSON.stringify([f.datos.cabecera, f.datos.caja]));
  f = entender(['2040', 'Cliente Prueba', '2000'].join(SALTO), { numero: '593990000003' }, GZ);
  chk(f.datos.caja === 'ZELLE', 'en ZELLE "2040 / NOMBRE / 2000": Zelle');
  chk(!entender(['150', 'CLIENTE PRUEBA', '145.5'].join(SALTO), { numero: '593990000003' }, GV).datos.caja, 'en otro grupo (VENEZUELA) no se toma como Binance/Zelle');

  // correo + monto en un mismo mensaje
  let t = previa(correr(CORREO_MONTO, CON({ vistas: [VISTA('BINANCE'), VISTA('BINANCE'), VISTA('BINANCE')] })));
  console.log('     ' + t.split(SALTO).join(SALTO + '     '));
  chk(/→ iría a BINANCE, en 2 mensajes:/.test(t) && t.indexOf('— 1 —' + SALTO + 'pagos.prueba@example.com') !== -1 && /así lo pasa siempre el equipo \(3 de 3\)/.test(t),
      'correo + monto y el cliente SIEMPRE va por Binance: va a BINANCE (y dice por que)', '-> ' + JSON.stringify(t));
  t = previa(correr(CORREO_MONTO, CON({ vistas: [VISTA('ZELLE'), VISTA('ZELLE')] })));
  chk(/→ iría a ZELLE, en 2 mensajes:/.test(t), '...y si siempre va por Zelle: a ZELLE', '-> ' + JSON.stringify(t.split(SALTO)[2]));
  t = previa(correr(CORREO_MONTO, CON()));
  chk(/Solo trae un correo y no sé si es Zelle o Binance/.test(t) && /➡️ al cliente: "¿Este pedido es para Zelle o para Binance\?"/.test(t) && !/sin país claro/.test(t), 'sin saber: le pregunta al cliente "¿Zelle o Binance?"', '-> ' + JSON.stringify(t));
  t = previa(correr(CORREO_MONTO, CON({ vistas: [VISTA('BINANCE'), VISTA('ZELLE')] })));
  chk(/no sé si es Zelle o Binance/.test(t), 'si a veces es Binance y a veces Zelle: pregunta');
  t = previa(correr(['Zelle', 'pagos.prueba@example.com', 'Ana Prueba', '200$'].join(SALTO), CON({ vistas: [VISTA('BINANCE'), VISTA('BINANCE')] })));
  chk(/→ iría a ZELLE/.test(t), 'si el cliente DICE Zelle, manda lo que dice (no lo de siempre)');

  // sin monto: pedirle el monto en dolares
  t = previa(correr(['Banco de Venezuela', '01020000000000000001', 'Maria Prueba', 'CI 10000001'].join(SALTO), CON()));
  chk(/Sin monto: falta que diga cuánto\.\n➡️ al cliente \(si en 3 min no lo manda\): "Por favor, indíquenos el monto en dólares \(\$\) de este pedido\."/.test(t), 'sin monto: se le pediria el monto en dólares', '-> ' + JSON.stringify(t));
  t = previa(correr(['Binance TRC20', 'TQn9Y2khEsLJW1ChVWFMSMeRDow5KcbLSE'].join(SALTO), CON()));
  chk(/indíquenos el monto en dólares/.test(t), '...tambien en Binance/Zelle');

  // un renglon que es SOLO un numero, junto a los datos de la cuenta: es el monto (caso real del 28/11: "correo / billetera / / 500")
  const SOLO_NUM = ['pagos.prueba@example.com', 'TQn9Y2khEsLJW1ChVWFMSMeRDow5KcbLSE', '', '', '500'].join(SALTO);
  let r0 = reg0(entender(SOLO_NUM));
  chk(r0 && r0.tipo === 'beneficiario' && r0.pais === 'USDT' && r0.monto_usd === 500, '"correo / billetera / / 500": el 500 es el monto (en dólares, es Binance)', '-> ' + JSON.stringify(r0 && { pais: r0.pais, usd: r0.monto_usd, sm: r0.datos.monto_sin_moneda }));
  t = previa(correr(SOLO_NUM, CON()));
  chk(t.indexOf('500' + SALTO + 'CLIENTE PRUEBA' + SALTO + '485') !== -1 && !/Sin monto/.test(t), '...y la vista previa sale con 500 / NOMBRE / 485 (sin "sin monto")', '-> ' + JSON.stringify(t));
  r0 = reg0(entender(['Banco de Venezuela', '01020000000000000001', 'Maria Prueba', 'CI 10000001', '1.500'].join(SALTO)));
  chk(r0 && r0.datos.monto_sin_moneda === 1500 && r0.monto_usd === null, 'en Venezuela el número solo queda como monto sin moneda (no se asume que son dólares)', '-> ' + JSON.stringify(r0 && { usd: r0.monto_usd, sm: r0.datos.monto_sin_moneda }));
  r0 = reg0(entender(['pagos.prueba@example.com', 'TQn9Y2khEsLJW1ChVWFMSMeRDow5KcbLSE', '500', '485'].join(SALTO)));
  chk(r0 && r0.monto_usd === null && !r0.datos.monto_sin_moneda, 'si hay DOS números solos, no se adivina cuál es el monto');

  // el pedido que se completa con el monto dice de cual es
  const fila = (texto, extra) => Object.assign({ id: 990 + (++n), estado: 'visto' }, entender(texto, extra));
  const BILL = 'TQn9Y2khEsLJW1ChVWFMSMeRDow5KcbLSE';
  const cuenta = fila(['BINANCE', BILL].join(SALTO));
  t = previa(correr('Pedido USDT 300$', CON({ recientes: [cuenta] })));
  chk(/\(junté 2 mensajes; completa el de las \d\d:\d\d\)/.test(t), 'la cuenta llego primero ("sin monto") y despues el monto: "(junté 2 mensajes; completa el de las HH:MM)"', '-> ' + JSON.stringify(t.split(SALTO)[2]));
  t = previa(correr(['BINANCE', BILL].join(SALTO), CON({ recientes: [fila('Pedido USDT 300$')] })));
  chk(/\(junté 2 mensajes\)/.test(t) && !/completa el de/.test(t), 'el monto llego primero: no hay nada que completar');
}

console.log('');
console.log('=== 26) FALLAS DE RST de la revision del 27/11: la cedula SIN etiqueta y el telefono "099 1234567" (28/11) ===');
{
  // cedulas inventadas que cumplen el digito verificador (modulo 10)
  const cedula = nueve => { let s = 0; for (let i = 0; i < 9; i++){ let v = Number(nueve[i]) * (i % 2 === 0 ? 2 : 1); if (v > 9) v -= 9; s += v; } return nueve + ((10 - (s % 10)) % 10); };
  const CED_PICH = cedula('170000001'), CED_GUAYAS = cedula('090000002');
  const CEL = '0991234567';
  let r = reg0(entender(['Produbanco 300$.', 'Código 175588.', CED_PICH + '.', CEL].join(SALTO)));
  chk(r && r.banco === 'Produbanco' && r.datos.cedula === CED_PICH && r.datos.telefono === CEL, 'Produbanco con la cédula y el teléfono SIN etiqueta: el que cumple el dígito verificador es la cédula', '-> ' + JSON.stringify(r && r.datos));
  let p = real(['Produbanco 300$.', 'Código 175588.', CED_PICH + '.', CEL].join(SALTO));
  chk(bancos(p).length === 1 && DEST_DE(bancos(p)[0].jid) === 'PRODUBANCO', '...y se publica (antes pedía la cédula)', '-> ' + JSON.stringify(p.envios.map(e => e.texto)));
  r = reg0(entender(['Produbanco', '300$', 'Codigo 175588', CED_PICH].join(SALTO)));
  chk(r && r.datos.cedula === CED_PICH, 'Produbanco con un solo número sin etiqueta (una cédula): es la cédula');
  r = reg0(entender(['Produbanco', '300$', 'Codigo 175588', CED_GUAYAS].join(SALTO)));
  chk(r && r.datos.cedula === CED_GUAYAS, 'una cédula de Guayas (empieza por 09) sola en Produbanco (pide cédula, no teléfono): es la cédula');
  r = reg0(entender(['Pacífico', 'Monto: 100$', 'Código: 474927', CED_GUAYAS, CEL].join(SALTO)));
  chk(r && r.datos.cedula === CED_GUAYAS && r.datos.telefono === CEL, 'Pacífico con una cédula de Guayas (09...) y un celular, sin etiquetas: separa bien cada uno', '-> ' + JSON.stringify(r && [r.datos.cedula, r.datos.telefono]));
  r = reg0(entender(['Pichincha', 'Código: 5478', CEL, 'Monto: $200'].join(SALTO)));
  chk(r && !r.datos.cedula && r.datos.telefono === CEL, 'un celular solo NO se toma como cédula (su 3er dígito no puede ser de cédula)');
  r = reg0(entender(['Produbanco', '300$', 'Codigo 175588', '1234567890'].join(SALTO)));
  chk(r && !r.datos.cedula, 'un número de 10 que no cumple el dígito verificador no se toma como cédula');
  // el telefono "099 1234567"
  r = reg0(entender(['Pichincha', '*200$*', 'Clave: 5478', '099 1234567'].join(SALTO)));
  chk(r && r.datos.telefono === '0991234567' && r.monto_usd === 200, '"099 1234567" (3 + 7) es el teléfono', '-> ' + JSON.stringify(r && r.datos));
  p = real(['Pichincha', '*200$*', 'Clave: 5478', '099 1234567'].join(SALTO));
  chk(bancos(p).length === 1, '...y el RST se publica (antes pedía el teléfono)');
  chk(reg0(entender(['Guayaquil', '+593 99 1234567', 'C1: 2403', 'C2: 2790', 'Monto: 500'].join(SALTO))).datos.telefono === '593991234567', '"+593 99 1234567" también');
}

console.log('');
console.log('=== 27) ECUADOR en 2 mensajes: el % de la hoja, minimo 1$ (Kelvin, 28/11) ===');
{
  const PAISES = ['ECUADOR'].map(nombre => ({ grupo_jid: '120363000000000701@g.us', nombre, tipo: 'destino', activo: true }));
  const CON = extra => Object.assign({ destinos: DESTINOS.concat(PAISES) }, extra || {});
  const previa = q => (q.envios.find(e => /📦 PEDIDO/.test(e.texto || '')) || {}).texto || '';
  const EC = ['Caren Prueba', 'C.I 1700000001', 'Banco Pichincha', 'Cta Ahorro # 2200000001', 'monto: 50$', 'Ecuador'].join(SALTO);
  let t = previa(correr(EC, CON()));
  console.log('     ' + t.split(SALTO).join(SALTO + '     '));
  chk(/→ iría a ECUADOR, en 2 mensajes:/.test(t) && t.indexOf('— 2 —' + SALTO + '51' + SALTO + 'CLIENTE PRUEBA' + SALTO + '50') !== -1, '50$ a Ecuador: el 1% es 0,50 -> se cobra el minimo 1$: 51 / NOMBRE / 50', '-> ' + JSON.stringify(t));
  t = previa(correr(EC.replace('monto: 50$', 'monto: 300$'), CON()));
  chk(t.indexOf('303' + SALTO + 'CLIENTE PRUEBA' + SALTO + '300') !== -1, '300$: el 1% (3$) es mas que 1$: 303 / NOMBRE / 300', '-> ' + JSON.stringify(t.split(SALTO).slice(5, 10)));
}

console.log('');
console.log('=== 28) EURO en 2 mensajes: lo cobrado en $ sale de la hoja (Europa), como el cotizador (Kelvin, 28/11) ===');
{
  const PAISES = [{ grupo_jid: '120363000000000702@g.us', nombre: 'EURO', tipo: 'destino', activo: true }];
  const CON = extra => Object.assign({ destinos: DESTINOS.concat(PAISES), grupo: Object.assign({}, GRUPO, { forma_pago: 'rst' }) }, extra || {});
  const previa = q => (q.envios.find(e => /📦 PEDIDO/.test(e.texto || '')) || {}).texto || '';
  const EU = ['ES48 2100 0000 0000 0000 0000', 'Leila Prueba Lopez', 'La caixa', '', '€500'].join(SALTO);
  // lo que da la app (src/motor.js) con las mismas filas de la hoja de prueba
  const ec = { nombre: 'Ecuador', codigo: 'USD', tasaProveedorEnvio: 1, margenEnvio: 3, tasaProveedorRecibo: 1, margenRecibo: 3, margenEnvioMayor: 1, margenReciboMayor: 1, margenMayorRST: null, margenMayorVolumen: null, factorEUR: 0 };
  const eu = { nombre: 'Europa', codigo: 'EUR', tasaProveedorEnvio: 1, margenEnvio: 20, tasaProveedorRecibo: 1, margenRecibo: 15, margenEnvioMayor: 17, margenReciboMayor: 1, margenMayorRST: null, margenMayorVolumen: null, factorEUR: 0 };
  const esperado = Math.round(motor.calcularConversionInversa(ec, eu, 500, [ec, eu], 'mayor_rst') * 100) / 100;
  const t = previa(correr(EU, CON()));
  console.log('     ' + t.split(SALTO).join(SALTO + '     '));
  chk(/→ iría a EURO, en 2 mensajes:/.test(t) && t.indexOf('— 1 —' + SALTO + EU.trim()) !== -1, 'un IBAN de España con "€500": va a EURO, en 2 mensajes (1: los datos tal cual)', '-> ' + JSON.stringify(t.split(SALTO).slice(0, 4)));
  chk(t.indexOf('— 2 —' + SALTO + (Number.isInteger(esperado) ? String(esperado) : esperado.toFixed(2)) + SALTO + 'CLIENTE PRUEBA' + SALTO + '500') !== -1,
      '2: lo cobrado en $ es el de la app (' + esperado + ') / NOMBRE / 500 euros', '-> ' + JSON.stringify(t));
  chk(/→ iría a EURO/.test(previa(correr(['REVOLUT', 'Michael Prueba', 'ES82 1583 0001 1690 2805 3800', 'IBAN, elegir pago inmediato', '200€'].join(SALTO), CON()))), '"200€" con IBAN (Revolut): también EURO');
}

console.log('');
console.log('=== 29) FORMATOS DE PAISES (protocolo de pedidos, 28/11): IBAN, Chile (RUT con K), Argentina (CBU/CVU, CUIT) y Peru (Yape) ===');
{
  const r = t => reg0(entender(t));
  let x = r(['ES96 0182 0000 0000 0000 0001', 'Gordito Prueba', '', '€200'].join(SALTO));
  chk(x && x.tipo === 'beneficiario' && x.pais === 'España' && x.datos.destino_sugerido === 'EURO' && x.monto_local === 200 && x.moneda === 'EUR',
      'un IBAN que trae "0182" (como una cuenta de Venezuela) + "€200": es EURO, 200 €', '-> ' + JSON.stringify(x && { pais: x.pais, local: x.monto_local, mon: x.moneda }));
  x = r(['Maria Prueba', '01020000000000000001', 'Banco de Venezuela', '100$'].join(SALTO));
  chk(x && x.pais === 'Venezuela', '...y una cuenta de Venezuela de verdad sigue siendo de Venezuela');
  x = r(['NOMBRE APELLIDO', '24.000.000-K', 'Banco Estado', 'CuentaRUT', '18.240 clp'].join(SALTO));
  chk(x && x.tipo === 'beneficiario' && x.pais === 'Chile' && x.monto_local === 18240, 'Chile: RUT con K y CuentaRUT (el RUT es la cuenta): pedido a CHILE', '-> ' + JSON.stringify(x && { tipo: x.tipo, pais: x.pais }));
  x = r(['NOMBRE APELLIDO', '27.000.000-8', 'Mach - BCI', 'Cuenta Corriente', '777900000000', '18.240 clp'].join(SALTO));
  chk(x && x.pais === 'Chile' && JSON.stringify(x.datos.cuentas) === '["777900000000"]', 'Chile: el RUT va como documento y la cuenta es la cuenta', '-> ' + JSON.stringify(x && x.datos.cuentas));
  x = r(['Titular: Nombre Apellido', 'CUIT/CUIL: 27-00000000-4', 'Alias: nombre.bru.0000', 'CBU: 1430001713000000000000', '29.200 Pesos Argentinos'].join(SALTO));
  chk(x && x.pais === 'Argentina' && JSON.stringify(x.datos.cuentas) === '["1430001713000000000000"]' && x.datos.cedulas.indexOf('27000000004') !== -1, 'Argentina: CBU es la cuenta y el CUIT el documento', '-> ' + JSON.stringify(x && [x.datos.cuentas, x.datos.cedulas]));
  x = r(['Nombre Apellido', '0000003100000000000001', 'PREX', '30.000 ars'].join(SALTO));
  chk(x && x.pais === 'Argentina', 'Argentina: un CVU de 22 dígitos sin decir "CBU" (PREX)');
  x = r(['900 000 000 Nombre Apellido', 'Carnet de extranjería: 000000000', 'Yape', 'Perú 🇵🇪', '75$', 'Tasa 3.32', '249 soles'].join(SALTO));
  chk(x && x.tipo === 'beneficiario' && x.pais === 'Perú' && JSON.stringify(x.datos.cuentas) === '["900000000"]' && x.monto_usd === 75 && x.monto_local === 249, 'Perú: Yape "900 000 000" con carnet de extranjería (antes salía como pregunta)', '-> ' + JSON.stringify(x && { tipo: x.tipo, cuentas: x.datos.cuentas }));
  x = r(['Pichincha', 'Código: 5478', 'Teléfono: 0990000004', 'Monto: $200'].join(SALTO));
  chk(x && x.tipo === 'rst', 'un RST normal no cambia');
}

console.log('');
console.log('=== 30) EFECTIVO EN VENEZUELA ("MONEY Venezuela", 28/11): requisitos, % por estado de la hoja y la foto de la cedula ===');
{
  const PAISES = [{ grupo_jid: '120363000000000703@g.us', nombre: 'MONEY Venezuela', tipo: 'destino', activo: true }];
  const CON = extra => Object.assign({ destinos: DESTINOS.concat(PAISES) }, extra || {});
  const previa = q => (q.envios.find(e => /📦 PEDIDO/.test(e.texto || '')) || {}).texto || '';
  const movs = q => q.envios.flatMap(e => e.movimientos || []);
  const r = (t, extra) => reg0(entender(t, extra));
  // 1) la foto de la cedula con los datos en el pie
  const PIE = ['Envío $', 'Mérida - Venezuela', '', 'Recibe: *Ana Prueba*', 'CI: *20.000.001*', 'Contacto: *04140000001*', 'Monto de entrega: $100', 'Merida', '', 'Envia Pedro Prueba'].join(SALTO);
  let x = r(PIE, { imagen: true });
  chk(x && x.tipo === 'beneficiario' && x.pais === 'Efectivo Venezuela' && x.datos.destino_sugerido === 'MONEY Venezuela' && x.monto_usd === 100,
      'foto de la cédula con los datos en el pie: pedido en EFECTIVO a MONEY Venezuela, 100$', '-> ' + JSON.stringify(x && { pais: x.pais, usd: x.monto_usd }));
  const ef = (x && x.datos.efectivo) || {};
  chk(ef.ciudad === 'Mérida' && ef.telefono === '04140000001' && ef.recibe === 'Ana Prueba' && ef.envia === 'Pedro Prueba' && ef.cedula === '20000001' && ef.foto === true,
      '...con la ciudad, el teléfono, quién recibe, quién envía, la cédula y la foto', '-> ' + JSON.stringify(ef));
  let t = previa(correr(PIE, CON({ extra: { imagen: true } })));
  console.log('     ' + t.split(SALTO).join(SALTO + '     '));
  chk(/→ iría a MONEY Venezuela \(efectivo\), en 2 mensajes:/.test(t) && t.indexOf('— 1 —' + SALTO + '📷 [la foto de la cédula]' + SALTO + 'Envío $') !== -1
      && t.indexOf('— 2 —' + SALTO + '107' + SALTO + 'CLIENTE PRUEBA' + SALTO + 'Mérida' + SALTO + '100') !== -1 && !/Falta/.test(t),
      'Mérida 7% (hoja): 1) la foto con sus datos  2) 107 / NOMBRE / Mérida / 100 (nada falta)', '-> ' + JSON.stringify(t));
  let q = correr(PIE, CON({ extra: { imagen: true } }));
  chk(movs(q).some(m => m.tipo === 'pedido' && m.monto_usd === 107), 'el pedido se anota en el saldo por lo cobrado (107$)', '-> ' + JSON.stringify(movs(q)));
  // 2) en texto, sin ciudad y sin foto: se le piden las lineas que faltan de la plantilla
  const TXT = ['Quien recibe', 'nombre ana prueba', 'cédula 20000002', 'celular 04120000002', 'Quien envía', 'Pedro Prueba', '', '$300'].join(SALTO);
  t = previa(correr(TXT, CON()));
  chk(/⚠️ Falta la foto de la cédula y la ciudad\./.test(t) && /➡️ al cliente \(si en 3 min no lo manda\): "🇻🇪 REQUISITOS ENTREGA 🇻🇪\nDOLARES EN VENEZUELA\n\n2\. FOTO CEDULA:\n4\. Ciudad:\n\nRellenar este SMS ⚠️"/.test(t)
      && t.indexOf('¿?' + SALTO + 'CLIENTE PRUEBA' + SALTO + '¿ciudad?' + SALTO + '300') !== -1,
      'sin ciudad ni foto: le pide SOLO esas 2 líneas de la plantilla (y no calcula sin la ciudad)', '-> ' + JSON.stringify(t));
  const foto = Object.assign({ id: 1101, estado: 'visto' }, entender('', { imagen: true }));
  t = previa(correr(TXT, CON({ recientes: [foto] })));
  chk(!/foto de la cédula y/.test(t) && /La foto de la cédula sería la que mandó a las \d\d:\d\d/.test(t) && /📷 \[la foto de la cédula, de las \d\d:\d\d\]/.test(t),
      'si mandó una foto hace poco, esa es la cédula (ya no la pide)', '-> ' + JSON.stringify(t));
  // 3) la plantilla llena: "Pto La Cruz" esta en las ciudades de Anzoategui (7%)
  const PLANTILLA = ['🇻🇪 REQUISITOS ENTREGA 🇻🇪', 'DOLARES EN VENEZUELA', '', '1. Envío monto: 200 $', '2. FOTO CEDULA:', '3. número De quien recibe:04240000003', '4. Ciudad: Pto La Cruz.', '5. Quien envia: Luis Prueba', '', 'Rellenar este SMS ⚠️'].join(SALTO);
  t = previa(correr(PLANTILLA, CON({ recientes: [Object.assign({ id: 1102, estado: 'visto' }, entender('', { imagen: true }))] })));
  chk(t.indexOf('214' + SALTO + 'CLIENTE PRUEBA' + SALTO + 'Pto La Cruz' + SALTO + '200') !== -1 && /Anzoategui-Efectivo Venezuela/.test(t) && !/Falta/.test(t),
      'la plantilla llena (Pto La Cruz -> Anzoátegui 7%): 214 / NOMBRE / Pto La Cruz / 200', '-> ' + JSON.stringify(t));
  // 4) corto: "Valencia" esta en Carabobo, que en esta hoja va al 8% y escrita al reves ("Efectivo Venezuela-Carabobo")
  const CORTO = ['Valencia (trapichito)', 'Jorge Prueba', '04220000004', '400$', 'envía Yamil'].join(SALTO);
  t = previa(correr(CORTO, CON()));
  chk(t.indexOf('432' + SALTO + 'CLIENTE PRUEBA' + SALTO + 'Valencia' + SALTO + '400') !== -1, 'Valencia -> Carabobo al 8% (fila "Efectivo Venezuela-Carabobo"): 432 / NOMBRE / Valencia / 400', '-> ' + JSON.stringify(t));
  t = previa(correr(CORTO.replace('400$', '50$'), CON()));
  chk(/⚠️ El mínimo para Carabobo es 100\$ y pide 50\$\./.test(t), 'menos del mínimo de la hoja (Carabobo 100$): avisa', '-> ' + JSON.stringify(t));
  t = previa(correr(['Efectivo', 'Ciudad: Maturín', 'Recibe: Ana Prueba 04140000006', '100$', 'Envia: Pedro Prueba'].join(SALTO), CON()));
  chk(/⚠️ No encontré Maturín en la hoja de tasas/.test(t), 'una ciudad que no está en la hoja: avisa (¿entregamos ahí?)', '-> ' + JSON.stringify(t));
  // 5) la foto de la cedula llega DESPUES del texto (la IA la lee como cedula)
  const pedido = Object.assign({ id: 1103, estado: 'visto' }, entender(TXT));
  q = correr('', CON({ extra: { imagen: true }, foto: { tipo: 'cedula' }, recientes: [pedido] }));
  t = q.envios.map(e => e.texto || '').join(SALTO);
  chk(/🪪 Llegó la foto de la cédula del pedido en efectivo \(MONEY\) de las \d\d:\d\d\./.test(t), 'la foto llega después: "Llegó la foto de la cédula del pedido en efectivo"', '-> ' + JSON.stringify(t));
  // el telefono como lo copia el celular ("+58 416‐1234567", con el guion "‐"; caso real del 28/11) o con puntos
  x = r(['+58 416‐0000007', 'Recibe Luis Prueba', 'Envía Juan Prueba', 'Valencia', '', '$530,00'].join(SALTO));
  chk(x && x.datos.efectivo && x.datos.efectivo.telefono === '04160000007' && x.monto_usd === 530, '"+58 416‐0000007" (guion raro del celular): es el teléfono de quien recibe', '-> ' + JSON.stringify(x && x.datos.efectivo));
  x = r(['0416.000.00.08', 'Recibe Luis Prueba', 'Envia Juan', 'Valencia', '$530'].join(SALTO));
  chk(x && x.datos.efectivo && x.datos.efectivo.telefono === '04160000008', '"0416.000.00.08" con puntos también');
  // 6) lo que NO es efectivo
  chk(r(['Maria Prueba', '01020000000000000001', 'Banco de Venezuela', '100$'].join(SALTO)).pais === 'Venezuela', 'una cuenta de Venezuela sigue siendo VENEZUELA');
  chk(r(['Pago movil', '0102', '04140000005', 'V-20000005', '1500 bs'].join(SALTO)).pais === 'Venezuela', 'un pago móvil (con el código del banco) sigue siendo VENEZUELA');
  chk(r(['ES96 0182 0000 0000 0000 0001', 'Gordito Prueba', 'Valencia', '€200'].join(SALTO)).pais === 'España', 'un IBAN con "Valencia" (España) sigue siendo EURO');
  chk(r(['Pichincha', 'Código: 5478', 'Teléfono: 0990000004', 'Monto: $200'].join(SALTO)).tipo === 'rst', 'un RST no cambia');
}

console.log('');
console.log('=== 31) CONFIRMAR EL PAIS SOLO CUANDO HAY DUDA (Kelvin, 28/11): un banco que esta en varios paises -> "¿Ese envío es para X?" ===');
{
  const PAISES = ['PERÚ', 'CHILE', 'COLOMBIA', 'VENEZUELA', 'ARGENTINA', 'BRASIL'].map((nombre, i) => ({ grupo_jid: '12036300000000080' + i + '@g.us', nombre, tipo: 'destino', activo: true }));
  const CON = extra => Object.assign({ destinos: DESTINOS.concat(PAISES) }, extra || {});
  const previa = q => (q.envios.find(e => /📦 PEDIDO/.test(e.texto || '')) || {}).texto || '';
  const r = t => reg0(entender(t));
  // solo "Scotiabank": Perú es lo mas probable, pero esta en varios paises -> se pregunta
  const SCOTIA = ['Scotiabank', 'Cuenta 0000000000001', 'Ana Prueba', '100$'].join(SALTO);
  let x = r(SCOTIA);
  chk(x && x.pais === 'Perú' && x.datos.pais_dudoso && x.datos.pais_dudoso.por[0] === 'Scotiabank', 'solo "Scotiabank": Perú, pero marcado como dudoso', '-> ' + JSON.stringify(x && { pais: x.pais, d: x.datos.pais_dudoso }));
  let t = previa(correr(SCOTIA, CON()));
  console.log('     ' + t.split(SALTO).join(SALTO + '     '));
  chk(/→ iría a PERÚ/.test(t) && /⚠️ El país \(Perú\) lo saqué solo por Scotiabank, que está en varios países/.test(t) && /➡️ al cliente: "¿Ese envío es para Perú\?"/.test(t),
      '...la vista previa dice que hay que confirmarle: "¿Ese envío es para Perú?"', '-> ' + JSON.stringify(t));
  x = r(['Santander', 'Cuenta 0000000000002', 'Ana Prueba', '100$'].join(SALTO));
  chk(x && x.pais === 'Chile' && x.datos.pais_dudoso, '"Santander" solo: Chile, dudoso');
  x = r(['BBVA', 'Cuenta 0000000000003', 'Ana Prueba', 'DNI 00000003', '100$'].join(SALTO));
  chk(x && x.pais === 'Perú' && x.datos.pais_dudoso && x.datos.pais_dudoso.posibles.join() === 'Perú,Argentina,España', 'BBVA + DNI: coinciden en Perú, Argentina y España -> Perú, pero pregunta', '-> ' + JSON.stringify(x && { pais: x.pais, d: x.datos.pais_dudoso }));
  x = r(['Scotiabank', 'Cuenta 0000000000004', 'Ana Prueba', 'DNI 00000004', '100$'].join(SALTO));
  chk(x && x.pais === 'Perú' && !x.datos.pais_dudoso, 'Scotiabank + DNI: solo coinciden en Perú -> Perú sin preguntar');
  // con un dato UNICO del pais no se pregunta
  chk(!r(['Scotiabank', 'CCI 00000000000000000005', 'Ana Prueba', '100$', '330 soles'].join(SALTO)).datos.pais_dudoso, 'Scotiabank + CCI/soles (únicos de Perú): no pregunta');
  chk(!r(['Santander', 'Cuenta 0000000000006', 'Ana Prueba', '100$', 'Chile 🇨🇱'].join(SALTO)).datos.pais_dudoso, 'Santander + "Chile": no pregunta');
  chk(r(['Maria Prueba', '01020000000000000001', 'Banco de Venezuela', '100$'].join(SALTO)).datos.pais_dudoso === undefined, 'cuenta de Venezuela (20 dígitos): no pregunta');
  chk(!r(['Nequi', '3000000007', 'Ana Prueba', '100$'].join(SALTO)).datos.pais_dudoso, 'Nequi: no pregunta');
  chk(!r(['Yape 900 000 008', 'Ana Prueba', '100$'].join(SALTO)).datos.pais_dudoso, 'Yape: no pregunta');
  chk(!r(['Mercado Pago', 'Alias: ana.prueba.mp', 'CVU 0000003100000000000009', '30.000 ars'].join(SALTO)).datos.pais_dudoso, 'Mercado Pago con CVU/alias (Argentina): no pregunta');
  t = previa(correr(['Maria Prueba', '01020000000000000001', 'Banco de Venezuela', '100$'].join(SALTO), CON()));
  chk(!/al cliente: "¿Ese envío/.test(t), '...y en la vista previa de Venezuela no sale la pregunta');
  // sin pais (dos paises seguros a la vez): tambien se le pregunta
  t = previa(correr(['Nequi 3000000010', 'Pix 00000000010', 'Ana Prueba', '100$'].join(SALTO), CON()));
  chk(/sin país claro \(podría ser Colombia y Brasil\)/.test(t) && /➡️ al cliente: "¿Ese envío es para Colombia o para Brasil\?"/.test(t), 'Nequi y Pix a la vez: "¿Ese envío es para Colombia o para Brasil?"', '-> ' + JSON.stringify(t));
  // el monto en otro mensaje dice el pais: manda sobre la señal debil
  const fila = (texto, extra) => Object.assign({ id: 1200 + (++n), estado: 'visto' }, entender(texto, extra));
  t = previa(correr('Pedido Colombia 100$', CON({ recientes: [fila(['Scotiabank', 'Cuenta 0000000000011', 'Ana Prueba'].join(SALTO))] })));
  chk(/→ iría a COLOMBIA/.test(t) && !/lo saqué solo por/.test(t), 'la cuenta dice "Scotiabank" y el monto "Pedido Colombia 100$": va a COLOMBIA sin preguntar', '-> ' + JSON.stringify(t));
}

console.log('');
console.log('=== 32) RECIBO A ECUADOR (Kelvin, 28/11): abonó en pesos y se le paga en $ en Ecuador, sin %, solo el NOMBRE ===');
{
  const PAISES = ['ECUADOR', 'COLOMBIA'].map((nombre, i) => ({ grupo_jid: '12036300000000090' + i + '@g.us', nombre, tipo: 'destino', activo: true }));
  const CON = extra => Object.assign({ destinos: DESTINOS.concat(PAISES) }, extra || {});
  const previa = q => (q.envios.find(e => /📦 /.test(e.texto || '')) || {}).texto || '';
  const CTA = ['Pichincha', 'Cta ahorros 2200000001', 'Kevin Prueba', '0990000001'];
  let x = reg0(entender(CTA.concat(['160.000 COP']).join(SALTO)));
  chk(x && x.pais === 'Ecuador' && x.moneda === 'COP' && x.monto_local === 160000, 'cuenta de Ecuador con "160.000 COP": es Ecuador (no Colombia), en COP', '-> ' + JSON.stringify(x && { pais: x.pais, mon: x.moneda, local: x.monto_local }));
  let t = previa(correr(CTA.concat(['160.000 COP']).join(SALTO), CON()));
  console.log('     ' + t.split(SALTO).join(SALTO + '     '));
  chk(/PAGO DE UN RECIBO → iría a ECUADOR \(sin %/.test(t) && t.indexOf(SALTO + 'CLIENTE PRUEBA' + SALTO + 'Pichincha') !== -1 && /Monto: 160\.000 COP \+ \d+(\.\d+)? \$/.test(t) && !/RST o CUENTA/.test(t),
      'sale como RECIBO: solo el nombre, la cuenta y "Monto: 160.000 COP + X $"', '-> ' + JSON.stringify(t));
  t = previa(correr(CTA.concat(['Monto 55,59', 'es de los pesos que te pasé'].join(SALTO)).join(SALTO), CON()));
  chk(/PAGO DE UN RECIBO/.test(t) && /Monto 55,59/.test(t) && !/56[.,]59/.test(t), 'en $ pero "de los pesos que te pasé": recibo, sin sumar el %', '-> ' + JSON.stringify(t));
  t = previa(correr(CTA.concat(['Monto 50$']).join(SALTO), CON()));
  chk(!/RECIBO/.test(t) && /→ iría a ECUADOR, en 2 mensajes/.test(t), 'un envío normal a Ecuador sigue con su %');
  // pista 2: la FOTO de su pago en COP se recuerda (en la llave sinBanco:<grupo>)
  const q = correr('', CON({ extra: { imagen: true }, foto: { tipo: 'comprobante', monto: '160.000', moneda: 'COP' }, sinBanco: [] }));
  const guardado = q.envios.flatMap(e => e.redisSet || []).find(s => /^sinBanco:/.test(s.clave));
  chk(guardado && JSON.parse(guardado.valor).pagosOtra[0].moneda === 'COP' && JSON.parse(guardado.valor).pagosOtra[0].monto === 160000 && /💱 Pago en COP/.test(q.envios.map(e => e.texto || '').join(' ')),
      'foto de un pago de 160.000 COP: se recuerda hoy (y lo dice)', '-> ' + JSON.stringify(guardado));
  const HOY = { veces: [], pagosOtra: [{ ts: new Date(ABIERTO).getTime() - 3600000, monto: 160000, moneda: 'COP' }] };
  t = previa(correr(CTA.concat(['Monto 55$']).join(SALTO), CON({ sinBanco: HOY })));
  const conv = (t.match(/= (\d+(?:\.\d+)?) \$ a la tasa de recibo/) || [])[1];
  chk(/PAGO DE UN RECIBO/.test(t) && conv && /Monto: 160\.000 COP \+ 55 \$/.test(t), 'pagó hoy en COP y pide $ a Ecuador: RECIBO, con "160.000 COP + 55 $"', '-> ' + JSON.stringify(t));
  t = previa(correr(CTA.concat(['Monto ' + conv + '$']).join(SALTO), CON({ sinBanco: HOY })));
  chk(/cuadra con su pago de hoy en COP/.test(t) && !/revísalo/.test(t), 'pista 4: el monto en $ cuadra con sus pesos de hoy -> recibo sin aviso', '-> ' + JSON.stringify(t));
  chk(/revísalo/.test(previa(correr(CTA.concat(['Monto 55$']).join(SALTO), CON({ sinBanco: HOY })))), '...y si no cuadra, lo avisa');
  // desde el 08/12 la foto en COP SI es abono en $ (tasa de recibo mayor), y el RECIBO a Ecuador gasta esos mismos dolares (sin %)
  const mvq = q.envios.flatMap(e => e.movimientos || []);
  chk(mvq.length === 1 && mvq[0].tipo === 'pago' && Math.abs(mvq[0].monto_usd - Number(conv)) < 0.01, 'la foto de 160.000 COP se anota como ABONO por los mismos $ que da la hoja (' + conv + ' $)', '-> ' + JSON.stringify(mvq));
  const pedq = correr(CTA.concat(['Monto ' + conv + '$']).join(SALTO), CON({ sinBanco: HOY })).envios.flatMap(e => e.movimientos || []).filter(m => m.tipo === 'pedido');
  chk(pedq.length === 1 && Math.abs(pedq[0].monto_usd - Number(conv)) < 0.01 && /^ECUADOR \(recibo\)/.test(pedq[0].detalle), '...y el RECIBO a Ecuador se anota como pedido por esos mismos $ (sin %): el saldo queda en cero', '-> ' + JSON.stringify(pedq));
  chk(!/RECIBO/.test(previa(correr(CTA.concat(['Monto 50$']).join(SALTO), CON({ sinBanco: [1] })))), 'el formato viejo de la llave (solo la lista) sigue sirviendo');
}

console.log('');
console.log('=== 33) CUENTA SIN MONTO + UN PAGO DE HACE POCO (Kelvin, 30/11): el pedido es por el monto del RST o de la captura (30 min) ===');
{
  const PAISES = ['BINANCE', 'ZELLE', 'VENEZUELA', 'MONEY Venezuela'].map((nombre, i) => ({ grupo_jid: '1203630000000009' + String(10 + i) + '@g.us', nombre, tipo: 'destino', activo: true }));
  const CON = extra => Object.assign({ destinos: DESTINOS.concat(PAISES), grupo: Object.assign({}, GRUPO, { forma_pago: 'rst' }) }, extra || {});
  const previa = q => (q.envios.find(e => /📦 PEDIDO/.test(e.texto || '')) || {}).texto || '';
  const movs = q => q.envios.flatMap(e => e.movimientos || []);
  // los movimientos de HOY, con la hora contada hacia atras desde el mensaje que se va a correr
  const SALDO = lista => { const ahora = (1795000000 + n + 1) * 1000; return { saldo: { grupo_jid: GRUPO.grupo_jid, saldo_corrido: 0,
    hoy: lista.map(([tipo, monto, detalle, minAntes], i) => ({ id: 1300 + i, fecha: new Date(ahora - minAntes * 60000).toISOString(), tipo, forma: 'rst', monto_usd: monto, detalle, mensaje_id: 'P' + i })) } }; };
  const TRC = 'TQn9Y2khEsLJW1ChVWFMSMeRDow5KcbLSE';
  const BIN_SIN = ['Binance TRC20', TRC].join(SALTO);
  // 1) el pago llego ANTES (10 min): el pedido es por ese monto
  let q = correr(BIN_SIN, CON(SALDO([['pago', 500, 'RST Produbanco', 10]])));
  let t = previa(q);
  console.log('     ' + t.split(SALTO).join(SALTO + '     '));
  chk(t.indexOf('500' + SALTO + 'CLIENTE PRUEBA' + SALTO + '485') !== -1 && /tomé los 500\$ de su RST de las \d\d:\d\d/.test(t) && /➡️ al cliente \(para confirmar\): "¿Este pedido es por los 500\$ de su RST\?"/.test(t) && !/Sin monto/.test(t),
      'billetera sin monto + RST de 500$ de hace 10 min: 500 / NOMBRE / 485 y se le confirma "¿Este pedido es por los 500$ de su RST?"', '-> ' + JSON.stringify(t));
  chk(movs(q).some(m => m.tipo === 'pedido' && m.monto_usd === 500), '...y el pedido se anota por 500$ (queda pagado con ese RST)');
  // 2) el pago es de HORAS antes: se le pide el monto
  t = previa(correr(BIN_SIN, CON(SALDO([['pago', 500, 'RST Produbanco', 120]]))));
  chk(/Sin monto/.test(t) && !/tomé los/.test(t), 'el pago es de hace 2 horas: NO lo toma, se le pide el monto', '-> ' + JSON.stringify(t));
  // 3) ese pago ya tiene su pedido despues: no se usa dos veces
  t = previa(correr(BIN_SIN, CON(SALDO([['pago', 500, 'RST Produbanco', 20], ['pedido', 500, 'BINANCE 500 → 485', 15]]))));
  chk(/Sin monto/.test(t) && !/tomé los/.test(t), 'el RST de hace 20 min ya tiene su pedido (de hace 15): no se usa otra vez', '-> ' + JSON.stringify(t));
  // 4) Zelle: el pago es lo COBRADO (se le quita el %): 3% -> 500 / 1,03 = 485,44
  t = previa(correr(['Zelle', 'pagos.prueba@example.com', 'Ana Prueba'].join(SALTO), CON(SALDO([['pago', 500, 'foto de pago', 5]]))));
  chk(t.indexOf('500' + SALTO + 'CLIENTE PRUEBA' + SALTO + '485.44') !== -1 && /de su pago de las/.test(t), 'Zelle + foto de pago de 500$: 500 / NOMBRE / 485.44 (el pago es lo cobrado)', '-> ' + JSON.stringify(t));
  // 5) al reves: la cuenta llego PRIMERO sin monto y el RST llega despues -> la completa
  const cuenta = Object.assign({ id: 1350, estado: 'visto' }, entender(BIN_SIN));
  q = correr(['Pichincha', 'Código: 5478', 'Teléfono: 0990000004', 'Monto: $300'].join(SALTO), CON(Object.assign({ recientes: [cuenta] }, SALDO([]))));
  t = previa(q);
  chk(/📦 PEDIDO \(completa el de las \d\d:\d\d con su RST\) → iría a BINANCE/.test(t) && t.indexOf('300' + SALTO + 'CLIENTE PRUEBA' + SALTO + '291') !== -1 && /Su cuenta de las \d\d:\d\d llegó sin monto: tomé los 300\$ de su RST/.test(t),
      'la billetera llegó sin monto y después un RST de 300$: el RST la completa (300 / NOMBRE / 291)', '-> ' + JSON.stringify(t));
  chk(movs(q).filter(m => m.tipo === 'pedido').length === 1 && movs(q).some(m => m.tipo === 'pago' && m.monto_usd === 300), '...se anotan el pago y el pedido');
  t = previa(correr(['Pichincha', 'Código: 5479', 'Teléfono: 0990000004', 'Monto: $300'].join(SALTO), CON(Object.assign({ recientes: [cuenta] }, SALDO([['pago', 200, 'RST Pichincha', 0.01]])))));
  chk(!t, '...pero si ya hubo otro pago después de la cuenta (ese ya la completó): no se repite', '-> ' + JSON.stringify(t));
  // 6) una cuenta CON monto no cambia
  t = previa(correr(['Binance TRC20', TRC, '150$'].join(SALTO), CON(SALDO([['pago', 500, 'RST Produbanco', 10]]))));
  chk(t.indexOf('150' + SALTO + 'CLIENTE PRUEBA' + SALTO + '145.50') !== -1 && !/tomé los/.test(t), 'una cuenta que trae su monto (150$) no se toca');
  // 7) efectivo (MONEY): el pago es lo cobrado -> 107 / 1,07 = 100
  t = previa(correr(['Efectivo', 'Ciudad: Mérida', 'Recibe: Ana Prueba', '04140000009', 'Envia: Pedro Prueba'].join(SALTO), CON(SALDO([['pago', 107, 'RST Pichincha', 3]]))));
  chk(t.indexOf('107' + SALTO + 'CLIENTE PRUEBA' + SALTO + 'Mérida' + SALTO + '100') !== -1 && !/Falta el monto/.test(t), 'efectivo sin monto + RST de 107$: 107 / NOMBRE / Mérida / 100', '-> ' + JSON.stringify(t));
}

console.log('');
console.log('=== 29) CONSULTA DE TASA EN GRUPOS DEL MAYOR (30/11; desde el 21/12 se le contesta al cliente) ===');
{
  const CSV_CO = CSV_TASAS + '\nColombia,3420,8,3420,4,COP,4,4,0,4,4';
  const CON = extra => Object.assign({ modo: 'real', csv: CSV_CO }, extra || {});
  // 1) "Tasa del dia" sin pais -> pregunta para que pais (solo en avisos)
  let q = correr('Tasa del dia', CON());
  chk(q.envios.length === 1 && q.envios[0].jid === GRUPO.grupo_jid && q.envios[0].texto === '¿Para qué país necesitas la tasa?',
      '"Tasa del dia" sin pais: al cliente, pregunta para que pais', '-> ' + JSON.stringify(q.envios));
  // 2) "Para colombia amigo" con "Tasa del dia" hace 5 min -> responde tasa de Colombia 
  const preg = Object.assign({ id: 1401, estado: 'visto' }, entender('Tasa del dia'));
  q = correr('Para colombia amigo', CON({ recientes: [preg] }));
  chk(q.envios.length === 1 && q.envios[0].jid === GRUPO.grupo_jid && /Tasa Mayor — Colombia/.test(q.envios[0].texto) && /3\.273,6 COP/.test(q.envios[0].texto),
      '"Para colombia amigo" tras "Tasa del dia": responde tasa mayor de Colombia', '-> ' + JSON.stringify(q.envios));
  // 3) "Para colombia amigo" SIN pregunta previa -> no responde nada
  q = correr('Para colombia amigo', CON({ recientes: [] }));
  chk(q.envios.length === 0, '"Para colombia amigo" sin pregunta previa de tasa: no responde nada', '-> ' + JSON.stringify(q.envios));
  // 4) "Buenas tardes la tasa para Colombia?" -> responde directo la tasa de Colombia (solo avisos)
  q = correr('Buenas tardes la tasa para Colombia?', CON());
  chk(q.envios.length === 1 && q.envios[0].jid === GRUPO.grupo_jid && /Tasa Mayor — Colombia/.test(q.envios[0].texto) && /3\.273,6 COP/.test(q.envios[0].texto),
      '"Buenas tardes la tasa para Colombia?": responde directo la tasa mayor', '-> ' + JSON.stringify(q.envios));
  // 5) "A cómo tienen los bolívares?" -> responde RST, Por cuenta y $1.000+ de Venezuela
  q = correr('A cómo tienen los bolívares?', CON());
  chk(q.envios.length === 1 && q.envios[0].jid === GRUPO.grupo_jid && /Tasa Mayor — Venezuela/.test(q.envios[0].texto) && /RST:/.test(q.envios[0].texto) && /Por cuenta:/.test(q.envios[0].texto),
      '"A cómo tienen los bolívares?": responde RST y Por cuenta de Venezuela', '-> ' + JSON.stringify(q.envios));
  // 6) Foto RST en grupo de banco (01/12): origen debe ser 'manual' (no 'foto_ia') para que Supabase no rechace el INSERT
  const G_GYE = { grupo_jid: '120363000000000111@g.us', nombre: 'GUAYAQUIL', tipo: 'destino', activo: true, publicar: true };
  q = correr('', { modo: 'real', grupo: G_GYE, extra: { imagen: true }, foto: { tipo: 'comprobante', monto: 120, moneda: 'USD', banco: 'Guayaquil' } });
  chk(q.envios.length === 1 && q.envios[0].vigila && q.envios[0].vigila.origen === 'manual' && /120\$ \(foto\)/.test(q.envios[0].vigila.resumen),
      'foto RST en grupo de banco: se anota en vigilancia con origen="manual" y resumen "120$ (foto)"', '-> ' + JSON.stringify(q.envios[0] && q.envios[0].vigila));
  // 7) Nequi con +57 y espacio ("+57 321 0000001") -> reconocido como pedido a COLOMBIA (01/12)
  const PAISES_CO = [{ grupo_jid: '120363000000000599@g.us', nombre: 'COLOMBIA', tipo: 'destino', activo: true }];
  q = correr(['+57 321 0000001', 'Cédula 10000001', 'Nequi', '', '294,400', '89.14$'].join(SALTO), CON({ destinos: DESTINOS.concat(PAISES_CO) }));
  chk(q.envios.length === 1 && /iría a COLOMBIA/.test(q.envios[0].texto) && q.envios[0].movimientos && q.envios[0].movimientos[0].monto_usd === 89.14,
      'Nequi con +57 y espacio: se lee como pedido a COLOMBIA y se anota 89.14$ en saldo', '-> ' + JSON.stringify(q.envios));
  // 8) Kelvin/operadora cita un pago con "no cayó" -> anula el movimiento y recalcula saldo (01/12)
  const saldoConRebote = { grupo_jid: GRUPO.grupo_jid, saldo_corrido: 53.56, hoy: [{ id: 910, fecha: new Date().toISOString(), tipo: 'pago', forma: 'cuenta', monto_usd: 53.56, detalle: 'foto de pago', mensaje_id: 'MSG_REBOTE1' }] };
  q = correr('no cayó', CON({ extra: { fromMe: true, cita: 'MSG_REBOTE1' }, saldo: saldoConRebote }));
  chk(q.envios.length === 1 && q.envios[0].anulaciones && q.envios[0].anulaciones[0].mensaje_id === 'MSG_REBOTE1' && /Movimiento anulado/.test(q.envios[0].texto) && /pagó 0\$/.test(q.envios[0].texto),
      'Kelvin cita pago con "no cayó": emite anulacion y recalcula saldo a 0$', '-> ' + JSON.stringify(q.envios));
  // cliente (no equipo) escribiendo "anular" citando un mensaje -> ignorado
  q = correr('anular', CON({ extra: { cita: 'MSG_REBOTE1' }, saldo: saldoConRebote }));
  chk(!q.pasa, 'un cliente escribiendo "anular" NO puede anular movimientos', '-> pasa=' + q.pasa);
  // 9) Grupo COBROS (02/12): foto y textos de efectivo/vales se anotan sin alerta de vencimiento; resumenes con ✅🚛 se ignoran
  const G_COBROS = { grupo_jid: '120363000000000199@g.us', nombre: '🪪COBROS💳', tipo: 'destino', activo: true, publicar: true };
  q = correr('', { modo: 'real', grupo: G_COBROS, extra: { imagen: true }, foto: { tipo: 'comprobante', monto: 250, moneda: 'USD', banco: 'Efectivo' } });
  chk(q.envios.length === 1 && q.envios[0].vigila && q.envios[0].vigila.banco === 'cobros' && q.envios[0].vigila.sinAlerta === true && q.envios[0].vigila.origen === 'manual',
      'foto en grupo COBROS: se anota en vigilancia (banco="cobros", sinAlerta=true, origen="manual")', '-> ' + JSON.stringify(q.envios[0] && q.envios[0].vigila));
  const vigCobros = txt => {
    const f = entender(txt, { grupo: G_COBROS });
    f.fecha_mensaje = new Date().toISOString();
    return new Function('$', code('Vigilar Vencimiento'))(n => {
      if (n === 'Decidir') return { first: () => ({ json: f }) };
      if (n === 'Cuando lo Llama el Bot') return { first: () => ({ json: { grupo: G_COBROS } }) };
      if (n === 'Guardar en Supabase') return { first: () => ({ json: { id: 1 } }) };
      throw new Error(n);
    }).map(i => i.json);
  };
  let vc = vigCobros('60\nIngreso prueba');
  chk(vc.length === 1 && vc[0].banco === 'cobros' && /COBROS 60\$/.test(vc[0].resumen) && vc[0].alerta_resultado === 'no_aplica_rct',
      'COBROS texto "60 / Ingreso prueba": se anota 60$ sin alerta de vencimiento', '-> ' + JSON.stringify(vc));
  vc = vigCobros('Recibir 8k donde Prueba');
  chk(vc.length === 1 && /COBROS 8000\$/.test(vc[0].resumen), 'COBROS texto "Recibir 8k": se anota 8000$', '-> ' + JSON.stringify(vc));
  vc = vigCobros('360$ ✅🚛');
  chk(vc.length === 0, 'COBROS resumen "360$ ✅🚛": no se anota como movimiento nuevo', '-> ' + JSON.stringify(vc));
  // (20/12) RST SIN BANCO en COBROS: "Código 1552 / <telefono> / $280 / <nombre>" se leia como RST, no se anotaba y el ✅ no lo encontraba
  // (datos inventados)
  const rstSinBanco = ['Código 9876', '0990000000', '$280', '', 'Cliente prueba'].join('\n');
  const fRst = entender(rstSinBanco, { grupo: G_COBROS });
  chk(fRst.tipo === 'rst' && !(fRst.datos.registros[0] || {}).banco, 'COBROS "Código / teléfono / $280 / nombre": el lector lo ve como RST sin banco', '-> ' + JSON.stringify(fRst.datos.registros));
  vc = vigCobros(rstSinBanco);
  chk(vc.length === 1 && vc[0].banco === 'cobros' && /^COBROS 280\$ \(/.test(vc[0].resumen) && vc[0].alerta_resultado === 'no_aplica_rct' && !vc[0].cobro,
      'COBROS RST sin banco: se anota "COBROS 280$" (sin cobrar hasta el ✅)', '-> ' + JSON.stringify(vc));
  chk(vc.length === 1 && !/0990000000/.test(vc[0].resumen), 'COBROS RST sin banco: el teléfono no queda en el resumen', '-> ' + JSON.stringify(vc));
  vc = vigCobros(['Código 9876', '0990000000', '$150', 'Otro prueba ✅'].join('\n'));
  chk(vc.length === 1 && /^COBROS 150\$/.test(vc[0].resumen) && vc[0].cobro === 'cobrado', 'COBROS RST sin banco con ✅ escrito: entra ya cobrado', '-> ' + JSON.stringify(vc));
  vc = vigCobros(['Código 9876', 'Otro prueba'].join('\n'));
  chk(vc.length === 0, 'COBROS RST con solo el código (sin monto): no se anota nada', '-> ' + JSON.stringify(vc));
  // la EDICION a los pocos segundos llega como un mensaje vacío con editado_id: no se anota otra fila
  {
    const fEd = { mensaje_id: 'EDIT1', fecha_mensaje: new Date().toISOString(), grupo_jid: G_COBROS.grupo_jid, autor_rol: 'otro', tipo: 'otro', banco: null, monto_usd: null,
                  datos: { grupo_nombre: G_COBROS.nombre, editado_id: fRst.mensaje_id, evento: 'edicion' }, texto: '', estado: 'visto' };
    const r = new Function('$', code('Vigilar Vencimiento'))(n => {
      if (n === 'Decidir') return { first: () => ({ json: fEd }) };
      if (n === 'Cuando lo Llama el Bot') return { first: () => ({ json: { grupo: G_COBROS } }) };
      if (n === 'Guardar en Supabase') return { first: () => ({ json: { id: 2 } }) };
      throw new Error(n);
    });
    chk(r.length === 0, 'COBROS: la edición del RST (mensaje vacío con editado_id) no anota una segunda fila', '-> ' + JSON.stringify(r));
  }
  // (20/12, Kelvin: "¿Y los RCT también?") un RCT sin banco en COBROS se anota igual y suma con el ✅
  // (el lector puede dejarlo como RCT sin banco o como un cobro suelto; los dos caminos deben dar "COBROS 120$")
  {
    const rctTxt = ['Retiro con tarjeta', '$120', 'Cliente prueba'].join('\n');
    const fR = { mensaje_id: 'RCT1', fecha_mensaje: new Date().toISOString(), grupo_jid: G_COBROS.grupo_jid, autor_rol: 'otro', tipo: 'rct', banco: null, monto_usd: 120,
                 datos: { grupo_nombre: G_COBROS.nombre, autor_nombre: 'Prueba', registros: [{ tipo: 'rct', pais: 'Ecuador', banco: null, monto_usd: 120, datos: {} }] }, texto: rctTxt, estado: 'visto' };
    const rR = new Function('$', code('Vigilar Vencimiento'))(n => {
      if (n === 'Decidir') return { first: () => ({ json: fR }) };
      if (n === 'Cuando lo Llama el Bot') return { first: () => ({ json: { grupo: G_COBROS } }) };
      if (n === 'Guardar en Supabase') return { first: () => ({ json: { id: 3 } }) };
      throw new Error(n);
    }).map(i => i.json);
    chk(rR.length === 1 && rR[0].banco === 'cobros' && /^COBROS 120\$ \(/.test(rR[0].resumen) && !rR[0].cobro, 'COBROS RCT leído sin banco: se anota "COBROS 120$"', '-> ' + JSON.stringify(rR));
    vc = vigCobros(rctTxt);
    chk(vc.length === 1 && vc[0].banco === 'cobros' && /^COBROS 120\$ \(/.test(vc[0].resumen) && !vc[0].cobro, 'COBROS "Retiro con tarjeta / $120": se anota "COBROS 120$" (sin cobrar hasta el ✅)', '-> ' + JSON.stringify(vc));
    vc = vigCobros(rctTxt + ' ✅');
    chk(vc.length === 1 && /^COBROS 120\$/.test(vc[0].resumen) && vc[0].cobro === 'cobrado', 'COBROS RCT sin banco con ✅ escrito: entra ya cobrado', '-> ' + JSON.stringify(vc));
  }
  // un RST que SI dice su banco, pegado en COBROS, sigue yendo a ese banco como antes
  vc = vigCobros(['Pichincha', 'Código 9876', '$200'].join('\n'));
  chk(vc.length === 0 || vc.every(x => x.banco !== 'cobros'), 'COBROS RST que dice su banco: no se anota como COBROS (sigue como antes)', '-> ' + JSON.stringify(vc));
}

console.log('');
console.log('=== 34) PEDIDOS FIADOS DEL MISMO DIA VS PREPAGO OBLIGATORIO POR GRUPO (30/11) ===');
{
  const PAISES = ['BINANCE', 'ZELLE', 'VENEZUELA'].map((nombre, i) => ({ grupo_jid: '1203630000000009' + String(40 + i) + '@g.us', nombre, tipo: 'destino', activo: true }));
  const TRC = 'TQn9Y2khEsLJW1ChVWFMSMeRDow5KcbLSE';
  const PED = ['Binance TRC20', TRC, '500$'].join(SALTO);
  const textoDe = q => (q.envios.map(e => e.texto || '').join('\n'));

  // 1) Prepago obligatorio (permite_fiado = false) sin saldo: espera pago + sticker
  let q = correr(PED, { destinos: DESTINOS.concat(PAISES), grupo: Object.assign({}, GRUPO, { forma_pago: 'rst', permite_fiado: false }), saldo: { grupo_jid: GRUPO.grupo_jid, saldo_corrido: 0, hoy: [] } });
  let t = textoDe(q);
  chk(/⏳ Pedido esperando su pago/.test(t) && /sticker "Esperando su pago para procesar"/.test(t), 'prepago obligatorio (permite_fiado=false): pide pago y sticker', '-> ' + JSON.stringify(t));

  // 2) Fiado del mismo dia (permite_fiado = true) sin saldo y sin deuda de ayer: aprueba fiado hoy, sin sticker de espera
  q = correr(PED, { destinos: DESTINOS.concat(PAISES), grupo: Object.assign({}, GRUPO, { forma_pago: 'rst', permite_fiado: true, limite_fiado_usd: 2000, bloquear_si_debe_ayer: true }), saldo: { grupo_jid: GRUPO.grupo_jid, saldo_corrido: 0, hoy: [] } });
  t = textoDe(q);
  chk(/💳 Pedido aprobado \(fiado hoy\)/.test(t) && /📌 Fiado del mismo día: cobrar 500\$ hoy antes del cierre\. \(tope 2000\$\)/.test(t) && !/Esperando su pago/.test(t),
      'fiado hoy (permite_fiado=true) dentro del tope: aprueba fiado sin sticker de espera', '-> ' + JSON.stringify(t));

  // 3) Fiado pausado por deuda de dias anteriores (ayer quedo debiendo 300$)
  q = correr(PED, { destinos: DESTINOS.concat(PAISES), grupo: Object.assign({}, GRUPO, { forma_pago: 'rst', permite_fiado: true, bloquear_si_debe_ayer: true }), saldo: { grupo_jid: GRUPO.grupo_jid, saldo_corrido: -300, hoy: [] } });
  t = textoDe(q);
  chk(/🛑 Fiado pausado \(debe 300\$ de días anteriores\)/.test(t) && /sticker "Esperando su pago para procesar"/.test(t),
      'fiado con deuda de ayer (bloquear_si_debe_ayer=true): pausa el fiado y pide pago', '-> ' + JSON.stringify(t));

  // 4) Fiado pausado por superar tope (limite 400$, pedido 500$)
  q = correr(PED, { destinos: DESTINOS.concat(PAISES), grupo: Object.assign({}, GRUPO, { forma_pago: 'rst', permite_fiado: true, limite_fiado_usd: 400, bloquear_si_debe_ayer: true }), saldo: { grupo_jid: GRUPO.grupo_jid, saldo_corrido: 0, hoy: [] } });
  t = textoDe(q);
  chk(/🛑 Fiado pausado \(supera tope de 400\$\)/.test(t) && /sticker "Esperando su pago para procesar"/.test(t),
      'fiado que supera limite_fiado_usd: pausa el fiado y avisa', '-> ' + JSON.stringify(t));

  // 5) Si ayer debia 300$ pero HOY ya pago 300$, vuelve a poder fiar hoy (deudaAyer = 0)
  const ahoraIso = new Date((1795000000 + n + 1) * 1000 - 60000).toISOString();
  q = correr(PED, { destinos: DESTINOS.concat(PAISES), grupo: Object.assign({}, GRUPO, { forma_pago: 'rst', permite_fiado: true, limite_fiado_usd: 1000, bloquear_si_debe_ayer: true }),
    saldo: { grupo_jid: GRUPO.grupo_jid, saldo_corrido: 0, hoy: [{ id: 1901, fecha: ahoraIso, tipo: 'pago', forma: 'rst', monto_usd: 300, detalle: 'RST Pichincha', mensaje_id: 'PG1' }] } });
  t = textoDe(q);
  chk(/💳 Pedido aprobado \(fiado hoy\)/.test(t) && !/de días anteriores/.test(t),
      'si ayer debia 300$ pero hoy ya los pago: puede volver a fiar hoy', '-> ' + JSON.stringify(t));
}

console.log('');
console.log('=== 34) RECARGA DE CELULAR (Kelvin, 30/11): es un pedido a ECUADOR sin % ===');
{
  const PAISES = [{ grupo_jid: '120363000000000990@g.us', nombre: 'ECUADOR', tipo: 'destino', activo: true }];
  const CON = extra => Object.assign({ destinos: DESTINOS.concat(PAISES) }, extra || {});
  const previa = q => (q.envios.find(e => /📦 PEDIDO/.test(e.texto || '')) || {}).texto || '';
  const REC = ['Recarga tuenti', '099-000-0011', 'Juan Prueba', '20$'].join(SALTO);
  const x = reg0(entender(REC));
  chk(x && x.tipo === 'beneficiario' && x.pais === 'Ecuador' && x.monto_usd === 20 && x.datos.recarga && x.datos.recarga.operadora === 'Tuenti' && x.datos.recarga.telefono === '0990000011',
      '"Recarga tuenti / teléfono / nombre / 20$": pedido a ECUADOR, recarga Tuenti de 20$', '-> ' + JSON.stringify(x && { tipo: x.tipo, pais: x.pais, usd: x.monto_usd, rec: x.datos.recarga }));
  const t = previa(correr(REC, CON()));
  console.log('     ' + t.split(SALTO).join(SALTO + '     '));
  chk(/→ iría a ECUADOR/.test(t) && t.indexOf('20' + SALTO + 'CLIENTE PRUEBA' + SALTO + '20') !== -1 && /sin %/.test(t), '...sin %: 20 / NOMBRE / 20', '-> ' + JSON.stringify(t));
  chk(reg0(entender(['Recarga claro 0990000012', '10'].join(SALTO))).datos.recarga.operadora === 'Claro', '"Recarga claro" también');
  chk(reg0(entender(['Pichincha', 'Código: 5478', 'Teléfono: 0990000004', 'Monto: $200'].join(SALTO))).tipo === 'rst', 'un RST no cambia');
}

console.log('');
console.log('=== 34) REVISION DEL 01/12: la cuenta con espacios ("744 5011 8731") y el celular de Venezuela con espacios ===');
{
  const r = t => reg0(entender(t));
  let x = r(['744 5011 8731', 'AHORROS', 'MONICA PRUEBA', 'CC 1000000001', 'PESOS: 79.290,62', '$24,01'].join(SALTO));
  chk(x && x.tipo === 'beneficiario' && JSON.stringify(x.datos.cuentas) === '["74450118731"]' && x.monto_usd === 24.01 && x.pais === 'Colombia' && x.datos.destino_sugerido === 'COLOMBIA',
      'una cuenta de Colombia en bloques con espacios ("744 5011 8731") + "CC" + "PESOS": UNA cuenta, pedido a COLOMBIA (antes no se leía)', '-> ' + JSON.stringify(x && { tipo: x.tipo, cuentas: x.datos.cuentas, usd: x.monto_usd, pais: x.pais }));
  x = r(['Banco Pichincha', '2200000001 Ana Prueba', 'CI 1700000001', 'monto: 21$'].join(SALTO));
  chk(x && x.pais !== 'Colombia', '"CI" (cédula de Ecuador/Venezuela) no es "CC": no se vuelve Colombia');
  x = r(['Pichincha', 'Código: 5478', '099 123 4567', 'Monto: $200'].join(SALTO));
  chk(x && x.tipo === 'rst' && x.datos.telefono === '0991234567', 'un RST con el teléfono "099 123 4567" sigue siendo RST (el teléfono no se vuelve cuenta)');
  x = r(['Guayaquil', '0990000031', '2345 6543', '500'].join(SALTO));
  chk(x && x.tipo === 'rst' && x.datos.codigos.length === 2, 'Guayaquil con los 2 códigos en un renglón ("2345 6543", 8 dígitos): siguen siendo 2 códigos', '-> ' + JSON.stringify(x && x.datos.codigos));
  x = r(['Pago movil', '0102', '0414 123 4567', 'V-20000005', '1500 bs'].join(SALTO));
  chk(x && x.pais === 'Venezuela' && x.datos.pago_movil === true && !(x.datos.cuentas || []).includes('04141234567'), 'pago móvil con el celular "0414 123 4567": es el teléfono, no una cuenta', '-> ' + JSON.stringify(x && { pais: x.pais, pm: x.datos.pago_movil, cuentas: x.datos.cuentas }));
  // Pepe Prueba (01/12): alguien de su lado escribe SIN telefono (WhatsApp solo manda su LID "123@lid"; el de prueba es 123)
  {
    const SIN_TEL = { numero: '' };
    const G_LID = Object.assign({}, GRUPO, { operador_extra_whatsapp: '593990000009,123' });
    let f = entender('hola', SIN_TEL, G_LID);
    chk(f && f.autor_rol === 'operador_extra', 'autor SIN teléfono cuyo LID está en operador_extra_whatsapp (con coma): es su operador extra', '-> ' + JSON.stringify(f && [f.autor_rol, f.autor_numero]));
    f = entender('hola', SIN_TEL);
    chk(f && f.autor_rol === 'otro', '...y si el LID no está anotado: sigue siendo "otro"');
    f = entender('hola', { numero: '593990000009' }, G_LID);
    chk(f && f.autor_rol === 'operador_extra', 'el operador extra de antes (el 1ro de la lista) se sigue reconociendo');
    f = entender('hola', { numero: '593990000002' }, Object.assign({}, GRUPO, { cliente_whatsapp: '593990000001, 593990000002' }));
    chk(f && f.autor_rol === 'cliente', 'cliente_whatsapp con 2 números: el 2do también es el cliente');
    const q = correr(['Banco Pichincha', '2200000001 Ana Prueba', 'CI 1700000001', 'monto: 21$'].join(SALTO), { extra: SIN_TEL, grupo: G_LID });
    chk(q.pasa && q.envios.some(e => /📦 PEDIDO/.test(e.texto || '')), '...y su pedido ya sale en la vista previa (antes no, por ser "otro")');
  }
  // 2da linea por COMO PAGO HOY (Kelvin, 01/12: Norma "paga por zelle" = CUENTA)
  const PAISES = [{ grupo_jid: '120363000000000950@g.us', nombre: 'VENEZUELA', tipo: 'destino', activo: true }];
  const previa = q => (q.envios.find(e => /📦 PEDIDO/.test(e.texto || '')) || {}).texto || '';
  const HOY = pagos => ({ destinos: DESTINOS.concat(PAISES), saldo: { saldo: { grupo_jid: GRUPO.grupo_jid, saldo_corrido: 0,
    hoy: pagos.map(([forma, monto], i) => ({ id: 1400 + i, fecha: new Date((1795000000 + n + 1) * 1000 - (60 - i) * 60000).toISOString(), tipo: 'pago', forma, monto_usd: monto, detalle: forma === 'rst' ? 'RST Pichincha' : 'foto de pago', mensaje_id: 'Q' + i })) } }.saldo });
  const VE = ['Banco de Venezuela', '01020000000000000001', 'Maria Prueba', 'CI 10000001', '100$'].join(SALTO);
  let t = previa(correr(VE, HOY([['cuenta', 300]])));
  chk(/MARIA|CLIENTE PRUEBA\nCUENTA\n/.test(t) && /así pagó hoy \(1 de 1 pagos por cuenta\/Zelle\)/.test(t), 'pagó hoy por Zelle (foto): la 2da línea es CUENTA', '-> ' + JSON.stringify(t));
  t = previa(correr(VE, HOY([['rst', 300]])));
  chk(/CLIENTE PRUEBA\nRST\n/.test(t), 'pagó hoy con RST: RST');
  t = previa(correr(VE, HOY([['rst', 100], ['cuenta', 200], ['cuenta', 50]])));
  chk(/CLIENTE PRUEBA\nCUENTA\n/.test(t), 'pagó de las dos formas: la que más usó (2 por cuenta de 3)');
}

console.log('');
console.log('=== 35) REVISION DEL 03/12: monto del SMS de Guayaquil, corte con solo gastos, "Pago por retiro" y "¿Zelle o Binance?" ya dicho ===');
{
  // 1) el SMS del banco pegado tal cual: el monto sin "$"
  const G = DESTINOS.find(d => d.nombre === 'GUAYAQUIL');
  const GUAYA = { tipo: 'destino', nombre: 'GUAYAQUIL', grupo_jid: G ? G.grupo_jid : '120363000000000105@g.us', operadora_whatsapp: '593990000003' };
  const SMS = 'Guayaquil Te hiciste un Efectivo Movil de 120.00. Ingresa primero esta clave: 3096 y luego ingresa esta siguiente clave:2621\nTlf.0990000005';
  let x = reg0(entender(SMS, { numero: '593990000003' }, GUAYA));
  chk(x && x.tipo === 'rst' && x.monto_usd === 120 && x.datos.codigos.length === 2, 'el SMS "Efectivo Movil de 120.00" pegado en el grupo: RST de 120$ con sus 2 claves (antes el monto quedaba vacío)', '-> ' + JSON.stringify(x && { tipo: x.tipo, usd: x.monto_usd, cods: x.datos.codigos }));
  x = reg0(entender('Guayaquil Te hiciste un Efectivo Movil de 400.00. Ingresa primero esta clave:9018 y luego ingresa esta siguiente clave: 2357'));
  chk(x && x.tipo === 'rst' && x.monto_usd === 400, '...también en el grupo del cliente (400.00)');
  // 2) el corte con SOLO gastos (total negativo): se dice y NO se cierra (pasa al proximo corte)
  const COB = { tipo: 'destino', nombre: '🪪COBROS💳', grupo_jid: '120363000000000990@g.us', operadora_whatsapp: '593990000003', publicar: false };
  let p = correr('Reporte hasta aquí', { grupo: COB, extra: { numero: '593990000077' }, corte: { cobrador: COB.grupo_jid, n_rst: 1, total_usd: -11, detalle: { cobradores: [{ cobrador: '593990000077', nombre: 'Carlos Prueba', n_rst: 1, total_usd: -11 }] } } });
  let t = (p.envios[0] || {}).texto || '';
  chk(/Carlos Prueba: -11\$/.test(t) && /Solo gastos: -11\$\. Se restan en el próximo corte\./.test(t) && !p.envios.flatMap(e => e.cortes || []).length,
      'corte con solo un gasto (-11$): lo dice y NO guarda el corte (el gasto se resta en el próximo)', '-> ' + JSON.stringify(t));
  p = correr('Reporte hasta aquí', { grupo: COB, extra: { numero: '593990000077' }, corte: { cobrador: COB.grupo_jid, n_rst: 4, total_usd: 1129, detalle: { cobradores: [{ cobrador: '593990000077', nombre: 'Carlos Prueba', n_rst: 4, total_usd: 1129 }] } } });
  chk(/Total corte: 1129\$/.test((p.envios[0] || {}).texto || '') && p.envios.flatMap(e => e.cortes || []).length === 1, '...y el próximo corte (1.140 - 11 = 1.129) sí se guarda');
  // 3) "Pago por retiro" (en el pedido o en un mensaje suyo de los 3 min anteriores) = 2da linea RST
  const PAISES = ['VENEZUELA', 'BINANCE', 'ZELLE'].map((nombre, i) => ({ grupo_jid: '12036300000000096' + i + '@g.us', nombre, tipo: 'destino', activo: true }));
  const CON = extra => Object.assign({ destinos: DESTINOS.concat(PAISES) }, extra || {});
  const previa = q => (q.envios.find(e => /📦 PEDIDO/.test(e.texto || '')) || {}).texto || '';
  const VE = ['Banco de Venezuela', '01020000000000000001', 'Maria Prueba', 'CI 10000001', '100$'].join(SALTO);
  t = previa(correr(VE + SALTO + 'Pago por retiro', CON()));
  chk(/\nRST\n/.test(t) && /el cliente lo dice: "/.test(t), '"Pago por retiro" en el pedido: la 2da línea es RST', '-> ' + JSON.stringify(t.split(SALTO).slice(2, 5)));
  const fila = (texto, extra) => Object.assign({ id: 1500 + (++n), estado: 'visto' }, entender(texto, extra));
  t = previa(correr(VE, CON({ recientes: [fila('Pago por retiro')] })));
  chk(/\nRST\n/.test(t), '..."Pago por retiro" en un mensaje suyo de hace segundos: también RST');
  t = previa(correr(VE + SALTO + 'pago por transferencia', CON()));
  chk(/\nCUENTA\n/.test(t), '"pago por transferencia": CUENTA');
  // 4) un correo solo, pero el cliente ya dijo "zelle" en las ultimas 2 horas: va a ZELLE sin preguntar
  const CORREO = ['pagos.prueba@example.com', 'Ana Prueba', '800$'].join(SALTO);
  t = previa(correr(CORREO, CON({ recientes: [fila('tienen zelle para 800$?')] })));
  chk(/→ iría a ZELLE/.test(t) && /porque el cliente lo dijo a las \d\d:\d\d \("tienen zelle para 800\$\?"\)/.test(t) && !/¿Este pedido es para Zelle o para Binance\?/.test(t),
      'correo solo + "tienen zelle para 800$?" antes: va a ZELLE y no le pregunta otra vez', '-> ' + JSON.stringify(t));
  t = previa(correr(CORREO, CON({ recientes: [fila('Tienes usdt?')] })));
  chk(/→ iría a BINANCE/.test(t), '...y si había preguntado por USDT: BINANCE');
  t = previa(correr(CORREO, CON()));
  chk(/¿Este pedido es para Zelle o para Binance\?/.test(t), '...sin nada dicho antes: sigue preguntando');
}

console.log('');
console.log('=== 36) REVISION DEL 04/12: "Monto:200" pegado, Colombia por "neki"/+57/tasa, Binance por ID y RST de otro banco ===');
{
  const r = t => reg0(entender(t));
  let x = r(['Banco: Pichincha ', 'Tlf: 0990000004', 'Monto:200', 'Código:  2664'].join(SALTO));
  chk(x && x.tipo === 'rst' && x.monto_usd === 200, '"Monto:200" pegado: el monto es 200 (antes le pedía el monto)', '-> ' + JSON.stringify(x && x.monto_usd));
  x = r(['+57 318 0000001 el neki de ana', '', 'Ana Prueba...3180000001', '', '270,000 pesos ', '', '81.52 $'].join(SALTO));
  chk(x && x.pais === 'Colombia' && x.datos.destino_sugerido === 'COLOMBIA' && x.monto_usd === 81.52 && x.monto_local === 270000,
      '"el neki de..." + celular +57 + "270,000 pesos" + "81.52 $": COLOMBIA, 81.52$ / 270.000 pesos', '-> ' + JSON.stringify(x && { pais: x.pais, usd: x.monto_usd, local: x.monto_local }));
  // pais por la tasa (con la hoja de prueba: Colombia mayor = 3.273,6)
  const PAISES = ['COLOMBIA', 'BINANCE', 'VENEZUELA'].map((nombre, i) => ({ grupo_jid: '12036300000000097' + i + '@g.us', nombre, tipo: 'destino', activo: true }));
  const CON = extra => Object.assign({ destinos: DESTINOS.concat(PAISES) }, extra || {});
  const previa = q => (q.envios.find(e => /📦 PEDIDO/.test(e.texto || '')) || {}).texto || '';
  let t = previa(correr(['Cuenta 12345678901', 'Ana Prueba', '318,35$', '1.054.400 pesos'].join(SALTO), CON()));
  chk(/→ iría a COLOMBIA/.test(t) && /No dice el país: por la tasa \(3312(,\d)? por \$\) es Colombia/.test(t), 'sin país pero "318,35$ / 1.054.400 pesos" (3.312 por $): por la tasa es COLOMBIA', '-> ' + JSON.stringify(t));
  t = previa(correr(['Cuenta 12345678901', 'Ana Prueba', '100$', '50.000'].join(SALTO), CON()));
  chk(/➡️ al cliente: "¿A qué país va ese pedido\?"/.test(t), 'si la tasa no cuadra con ningún país: "¿A qué país va ese pedido?"', '-> ' + JSON.stringify(t));
  // Binance por "ID:" + correo, juntado con el "para 300$ en Usdt" de al lado
  x = r(['ID: 123456789', 'pagos.prueba@example.com'].join(SALTO));
  chk(x && x.tipo === 'beneficiario' && x.pais === 'USDT' && x.datos.destino_sugerido === 'BINANCE', '"ID: 123456789 / correo": cuenta de BINANCE (antes no se leía)', '-> ' + JSON.stringify(x && { tipo: x.tipo, pais: x.pais }));
  chk(!r('ID: 123456789'), '...pero un "ID: 123456789" solo (sin correo ni Binance) no se toma');
  const fila = (texto, extra) => Object.assign({ id: 1600 + (++n), estado: 'visto' }, entender(texto, extra));
  t = previa(correr(['ID: 123456789', 'pagos.prueba@example.com'].join(SALTO), CON({ recientes: [fila('Buenas tardes para 300$ en Usdt')] })));
  chk(/junté 2 mensajes/.test(t) && /→ iría a BINANCE/.test(t) && t.indexOf('300' + SALTO + 'CLIENTE PRUEBA' + SALTO + '291') !== -1, '..."para 300$ en Usdt" + "ID / correo": pedido a BINANCE de 300 (300 / NOMBRE / 291)', '-> ' + JSON.stringify(t));
  // un RST de OTRO banco pegado en el grupo de un banco: aviso en el momento
  const PRODU = Object.assign({ tipo: 'destino', operadora_whatsapp: '593990000003' }, DESTINOS.find(d => d.nombre === 'PRODUBANCO'));
  const q = correr('Guayaquil Te hiciste un Efectivo Movil de 120.00. Ingresa primero esta clave: 3096 y luego ingresa esta siguiente clave:2621', { grupo: PRODU, extra: { numero: '593990000003' } });
  t = q.envios.map(e => e.texto || '').join(SALTO);
  chk(q.pasa && /En PRODUBANCO .* pegó un RST de Guayaquil \(120\$\) a las \d\d:\d\d\. ¿Va en ese grupo\? Debería ir en GUAYAQUIL\./.test(t), 'un RST de Guayaquil pegado en PRODUBANCO: aviso en el momento ("¿Va en ese grupo? Debería ir en GUAYAQUIL")', '-> ' + JSON.stringify(t));
  const q2 = correr(['Produbanco', 'C.i 1700000001', 'Código: 172762', 'Monto: 50$'].join(SALTO), { grupo: PRODU, extra: { numero: '593990000003' } });
  chk(!q2.envios.some(e => /pegó un RST de/.test(e.texto || '')), '...y un RST de Produbanco en PRODUBANCO no avisa nada');
}

console.log('');
console.log('=== 37) REVISION DEL 08/12: RST de Produbanco con la cedula y el codigo SIN etiquetas (Joaquin) ===');
{
  const cedula = nueve => { let s = 0; for (let i = 0; i < 9; i++){ let v = Number(nueve[i]) * (i % 2 === 0 ? 2 : 1); if (v > 9) v -= 9; s += v; } return nueve + ((10 - (s % 10)) % 10); };
  const CED = cedula('171234567');
  let x = reg0(entender(['Produbanco ', '158331', CED, '500$'].join(SALTO)));
  chk(x && x.tipo === 'rst' && x.banco === 'Produbanco' && x.datos.cedula === CED && JSON.stringify(x.datos.codigos) === '["158331"]' && x.monto_usd === 500,
      '"Produbanco / 158331 / cédula / 500$" sin etiquetas: es un RST de Produbanco completo (antes salía como pedido a una cuenta de Ecuador)', '-> ' + JSON.stringify(x && { tipo: x.tipo, ced: x.datos.cedula, cods: x.datos.codigos, usd: x.monto_usd }));
  const p = real(['Produbanco ', '158331', CED, '500$'].join(SALTO));
  chk(bancos(p).length === 1 && DEST_DE(bancos(p)[0].jid) === 'PRODUBANCO', '...y se publicaría en PRODUBANCO', '-> ' + JSON.stringify(p.envios.map(e => e.texto)));
  x = reg0(entender(['Banco Pichincha', '2200000001', 'Ana Prueba', 'CI 1700000001', '50$'].join(SALTO)));
  chk(x && x.tipo === 'beneficiario', 'una cuenta de Ecuador (número de cuenta + CI + monto, sin código suelto) sigue siendo un pedido');
  // Julio (sábado 05/12): los codigos con el emoji de numero PEGADO ("1️⃣1727"): son C1 y C2 de 4 digitos, no "11727"
  x = reg0(entender(['guayaquil', 'marquez', '', 'monto 300$', '1️⃣1727', '2️⃣1329', '098 000 0033'].join(SALTO)));
  chk(x && x.tipo === 'rst' && x.banco === 'Guayaquil' && JSON.stringify(x.datos.codigos) === '["1727","1329"]' && x.monto_usd === 300,
      '"1️⃣1727 / 2️⃣1329" pegados: C1 1727 y C2 1329 (antes "11727" y "21329", códigos de 5)', '-> ' + JSON.stringify(x && { cods: x.datos.codigos, usd: x.monto_usd }));
  x = reg0(entender(['guayaquil', '1️⃣ 2403', '2️⃣ 2790', '098 000 0033', '1️⃣5️⃣0️⃣$'].join(SALTO)));
  chk(x && JSON.stringify(x.datos.codigos) === '["2403","2790"]' && x.monto_usd === 150, '...con espacio sigue igual, y "1️⃣5️⃣0️⃣$" (todo en emojis) sigue siendo 150$', '-> ' + JSON.stringify(x && { cods: x.datos.codigos, usd: x.monto_usd }));
}

console.log('');
console.log('=== 38) LA FOTO DEL PAGO SE PASA A CAPTURES USDT + sticker "Verificando su depósito" al cliente (Kelvin, 08/12) ===');
{
  const CAPT = { grupo_jid: '120363000000000099@g.us', nombre: 'Captures USDT', tipo: 'destino', activo: true };
  const CONC = extra => Object.assign({ destinos: DESTINOS.concat([CAPT]), extra: { imagen: true }, saldo: { saldo: { grupo_jid: GRUPO.grupo_jid, saldo_corrido: 0, hoy: [] } } }, extra || {});
  const capt = q => q.envios.filter(e => e.etapa === 'captures');
  const PAGO = { tipo: 'comprobante', monto: 352.33, moneda: 'USD', banco: 'Banco Guayaquil', referencia: '111' };
  // modo REAL (grupo con publicar = true): la foto sale a Captures con el nombre del cliente, y el sticker al cliente
  let p = correr('', CONC({ modo: 'real', foto: PAGO }));
  const c = capt(p)[0] || {};
  chk(c.tipo === 'imagen' && c.jid === CAPT.grupo_jid && c.caption === 'CLIENTE PRUEBA' && c.base64 === 'QkFTRTY0' && c.mimetype === 'image/jpeg',
      'foto de un pago de 352,33$: se pasa la MISMA foto a Captures USDT con el nombre del cliente en el pie', '-> ' + JSON.stringify(p.envios.map(e => [e.etapa, e.tipo, e.jid, e.caption])));
  chk(sticker(p).length === 1 && /sticker-verificando-su-deposito\.webp$/.test(sticker(p)[0].sticker) && sticker(p)[0].jid === GRUPO.grupo_jid, '...y al cliente le llega el sticker "Verificando su depósito"');
  chk(p.envios.flatMap(e => e.movimientos || []).some(m => m.tipo === 'pago' && m.monto_usd === 352.33), '...y el pago se sigue anotando en el saldo');
  chk(p.envios.find(e => e.etapa === 'captures').estado_fila === 'a_captures', '...y la fila queda "a_captures"');
  // (31/12) lleva de que mensaje es, para marcarselo al cliente cuando el equipo confirme el capture
  chk(c.capturaPub && c.capturaPub.cliente_jid === GRUPO.grupo_jid && c.capturaPub.id_msg_cliente === p.fila.mensaje_id && c.capturaPub.nombre === 'CLIENTE PRUEBA' && /^352\.33\$/.test(c.capturaPub.detalle) && c.capturaPub.publicar === true,
      '...y sabe de qué mensaje del cliente es (para la marca de Captures)', '-> ' + JSON.stringify(c.capturaPub));
  // ENSAYO: nada sale a Captures ni al cliente; la vista previa en avisos va CON la foto y dice lo que haria
  p = correr('', CONC({ foto: PAGO }));
  chk(p.envios.length === 1 && p.envios[0].jid !== CAPT.grupo_jid && p.envios[0].tipo === 'imagen' && p.envios[0].base64 === 'QkFTRTY0'
      && /➡️ en Captures USDT: esta foto del pago \(352\.33\$ · Banco Guayaquil\) con el nombre "CLIENTE PRUEBA"/.test(p.envios[0].caption)
      && /➡️ al cliente: sticker "Verificando su depósito"/.test(p.envios[0].caption) && p.envios[0].texto === p.envios[0].caption,
      'ENSAYO: una sola vista previa en avisos, CON la foto, diciendo que iría a Captures y el sticker', '-> ' + JSON.stringify(p.envios.map(e => [e.tipo, e.jid, e.caption])));
  // de noche: se pasa a Captures y, en vez del sticker, un texto citando su foto: recibido y cuando se verifica (Kelvin, 24/12)
  p = correr('', CONC({ modo: 'real', foto: PAGO, hora: CERRADO }));
  chk(capt(p).length === 1 && sticker(p).length === 0 && p.envios.filter(e => e.etapa === 'cliente').length === 1 && p.envios.some(e => e.etapa === 'cliente' && e.jid === GRUPO.grupo_jid && e.citar === p.fila.mensaje_id && /^Comprobante recibido ✅.*verificaremos su depósito .*a partir de las \d/.test(e.texto)),
      'de NOCHE: la foto va a Captures y al cliente se le dice que se recibió y cuándo se verifica', '-> ' + JSON.stringify(p.envios.map(e => [e.etapa, e.texto])));
  // al abrir (Kelvin, 24/12): el sticker "Verificando su depósito" a quien mando su foto con el negocio cerrado, uno por grupo
  {
    const noche = JSON.parse(readFileSync('workflow_mayor_noche.json', 'utf8').replace(/^\uFEFF/, ''));
    const cod = _findNode(noche.nodes, 'Armar Verificando').parameters.jsCode;
    const G = n => '12036300000000010' + n + '@g.us';
    const grupos = [1, 2, 3, 4, 5].map(n => ({ grupo_jid: G(n), tipo: 'cliente', activo: n !== 5, publicar: n !== 4 }));
    const foto = (n, ec) => ({ grupo_jid: G(n), tipo: 'captura', estado: 'a_captures', fecha_mensaje: new Date(ec + ':00-05:00').toISOString() });
    const alAbrir = (ec, filas) => { const real = Date.now; Date.now = () => Date.parse(ec + ':00-05:00');
      try { return new Function('$', cod)(n => ({ all: () => (n === 'Leer Grupos de Clientes' ? grupos : filas).map(json => ({ json })) })).map(i => i.json); } finally { Date.now = real; } };
    const quien = x => x.map(e => e.jid.slice(-6, -5)).join();
    let e = alAbrir('2026-12-24T09:05', [foto(1, '2026-12-23T20:30'), foto(1, '2026-12-23T21:00'), foto(2, '2026-12-24T07:15'), foto(3, '2026-12-23T15:00'), foto(3, '2026-12-22T21:00'), foto(3, '2026-12-24T09:02'), foto(4, '2026-12-23T21:00'), foto(5, '2026-12-23T21:00')]);
    chk(quien(e) === '1,2' && e.every(x => /sticker-verificando-su-deposito\.webp$/.test(x.sticker)), 'al ABRIR (9:05): sticker a quien mandó su foto cerrado, uno por grupo; no a los de ayer de día, de otra noche, ya abierto, ni a grupos sin publicar', '-> ' + quien(e));
    e = alAbrir('2026-12-26T09:05', [foto(1, '2026-12-24T18:00'), foto(2, '2026-12-25T11:00'), foto(3, '2026-12-24T12:00')]);
    chk(quien(e) === '1,2', '...después de un día cerrado (25/12) les llega el 26 a los del 24 en la noche y los del 25', '-> ' + quien(e));
    chk(quien(alAbrir('2026-12-27T10:05', [foto(1, '2026-12-26T22:00')])) === '1', '...domingo a las 10:05');
    chk(!alAbrir('2026-12-24T12:00', [foto(1, '2026-12-23T20:30')]).length && !alAbrir('2026-12-24T09:05', [{}]).length, '...ejecutado a mano a otra hora no lo repite, y sin fotos no manda nada');
    const lee = _findNode(noche.nodes, 'Leer Comprobantes de Noche').parameters.filterString;
    chk(/estado=eq\.a_captures&tipo=eq\.captura/.test(lee) && noche.connections['Toca Abrir?'].main[0].map(c => c.node).join() === 'Leer RST en Espera,Leer Comprobantes de Noche', '...solo fotos pasadas a Captures (no los abonos en efectivo), al abrir');
  }
  // USDT (Binance) y soles (Plin) tambien van a Captures, como hacia el equipo
  p = correr('', CONC({ modo: 'real', foto: { tipo: 'comprobante', monto: 222.81, moneda: 'USDT', banco: 'no visible' } }));
  chk(capt(p).length === 1, 'pago en USDT: va a Captures');
  p = correr('', CONC({ modo: 'real', foto: { tipo: 'comprobante', monto: 240, moneda: 'S/.', banco: 'Plin' } }));
  chk(capt(p).length === 1 && capt(p)[0].captures.moneda === 'PEN' && !p.envios.flatMap(e => e.movimientos || []).length, 'pago en soles ("S/." por Plin): va a Captures, sin sumar dólares al saldo', '-> ' + JSON.stringify(p.envios.map(e => [e.etapa, e.captures])));
  // un pago sin monto legible: igual va a Captures (ahi lo verifican) y se avisa
  p = correr('', CONC({ modo: 'real', foto: { tipo: 'comprobante', monto: 'no visible', moneda: 'USD', banco: 'Banco Pichincha' } }));
  chk(capt(p).length === 1 && p.envios.some(e => /no pude leer el monto en dólares/.test(e.texto || '')), 'pago sin monto legible: igual va a Captures y se avisa que no se leyó el monto');
  // (15/12, Kelvin: "si algun pago no entiendes avisame al grupo de avisos") aviso CLARO y aparte, tambien en real
  const sinEntender = q => q.envios.filter(e => e.etapa === 'aviso' && /^⚠️ PAGO SIN ENTENDER — Cliente Prueba/.test(e.texto || ''));
  chk(sinEntender(p).length === 1 && sinEntender(p)[0].jid !== GRUPO.grupo_jid, '...y sale el aviso "⚠️ PAGO SIN ENTENDER" en avisos (real)', '-> ' + JSON.stringify(p.envios.map(e => [e.etapa, (e.texto || '').slice(0, 60)])));
  p = correr('', CONC({ modo: 'real', foto: { error: 'la IA no contesto' } }));
  chk(sinEntender(p).length === 1 && /no pude leer la foto/.test(sinEntender(p)[0].texto), 'la IA no pudo leer la foto: aviso "PAGO SIN ENTENDER" (no pude leer la foto)', '-> ' + JSON.stringify(p.envios.map(e => [e.etapa, e.texto])));
  const pedEsp = { id: 5, fecha: new Date(Date.now() - 20 * 60000).toISOString(), tipo: 'pedido', forma: null, monto_usd: 250, detalle: 'ZELLE 257.50 → 250', mensaje_id: 'M5' };
  p = correr('', CONC({ modo: 'real', foto: { tipo: 'otra' }, saldo: { grupo_jid: GRUPO.grupo_jid, saldo_corrido: -250, hoy: [pedEsp] } }));
  chk(sinEntender(p).length === 1 && /no es un pago, pero tiene 1 pedido\(s\) de hoy esperando su pago \(250\$\)/.test(sinEntender(p)[0].texto), 'foto "otra cosa" con un pedido esperando su pago: aviso (¿es su pago?)', '-> ' + JSON.stringify(p.envios.map(e => [e.etapa, e.texto])));
  p = correr('', CONC({ modo: 'real', foto: { tipo: 'otra' } }));
  chk(!sinEntender(p).length, 'foto "otra cosa" sin pedidos esperando: sin aviso (no llenar el grupo)');
  // grupo en ENSAYO: las vistas previas ya no salen por WhatsApp, pero este aviso SI (aparte, de verdad)
  p = correr('', CONC({ foto: { error: 'la IA no contesto' } }));
  chk(sinEntender(p).length === 1 && p.envios[0].etapa === 'ensayo', 'grupo en ENSAYO: el aviso "PAGO SIN ENTENDER" sale aparte de la vista de ensayo', '-> ' + JSON.stringify(p.envios.map(e => [e.etapa, (e.texto || '').slice(0, 50)])));
  p = correr('', CONC({ modo: 'real', foto: PAGO }));
  chk(!sinEntender(p).length, 'un pago que SI se entendio: sin aviso');
  // Bs y pesos chilenos TAMBIEN van a Captures (Kelvin, 08/12: "si se pasan a captures igual"); la moneda sale del BANCO aunque la
  // IA diga USD. Y el ABONO en $ es lo que dan a la tasa de RECIBO MAYOR de la hoja (la de los estados del mayor: Venezuela 1070,7 aqui)
  p = correr('', CONC({ modo: 'real', foto: { tipo: 'comprobante', monto: 21412, moneda: 'USD', banco: 'Banco de Venezuela', referencia: '9' } }));
  let mv = p.envios.flatMap(e => e.movimientos || []);
  chk(capt(p).length === 1 && capt(p)[0].captures.moneda === 'VES' && sticker(p).length === 1 && mv.length === 1 && mv[0].tipo === 'pago' && mv[0].monto_usd === 20 && /21\.412 VES a 1070,7/.test(mv[0].detalle),
      'Banco de Venezuela "21412 USD" (eran Bs): va a Captures como VES y el abono es 21412 ÷ 1070,7 = 20$ (tasa de recibo mayor)', '-> ' + JSON.stringify(p.envios.map(e => [e.etapa, e.captures, e.movimientos])));
  p = correr('', CONC({ foto: { tipo: 'comprobante', monto: 21412, moneda: 'VES', banco: 'Banesco' } }));
  chk(/💱 Pago en VES: 21\.412 VES ÷ 1070,7 \(tasa de recibo mayor de hoy\) = 20\$ de abono\./.test(p.envios[0].texto) && /💵 Pago: 20\$ \(foto de pago: 21\.412 VES a 1070,7, Banesco\)/.test(p.envios[0].texto),
      '...y la vista previa dice la cuenta: 21412 VES ÷ 1070,7 = 20$ de abono', '-> ' + JSON.stringify(p.envios[0].texto));
  // la tasa es la de "📥 Recibo" de los estados del mayor: calcularConversionInversa(pais, Ecuador, 1, 'mayor') con el motor de la app
  {
    const filas = CSV_TASAS.split('\n').map(l => l.split(','));
    const nn = v => (v === undefined || v === '') ? null : Number(v);
    const pais = r => ({ nombre: r[0], tasaProveedorEnvio: Number(r[1]) || 0, margenEnvio: Number(r[2]) || 0, tasaProveedorRecibo: Number(r[3]) || 0, margenRecibo: Number(r[4]) || 0, codigo: r[6], margenEnvioMayor: nn(r[9]), margenReciboMayor: nn(r[10]) });
    const ve = pais(filas.find(r => r[0] === 'Venezuela')), ec = pais(filas.find(r => r[0] === 'Ecuador'));
    const motor = await import('./src/motor.js');
    const tEstado = motor.calcularConversionInversa(ve, ec, 1, [ve, ec], 'mayor');
    chk(Math.abs(tEstado - 1070.71) < 0.05, 'la tasa 1070,7 es la misma que muestran los estados del mayor con el motor de la app', '-> ' + tEstado);
  }
  p = correr('', CONC({ foto: { tipo: 'comprobante', monto: 42.3, moneda: 'USD', banco: 'BancoEstado' } }));
  chk(p.envios[0].tipo === 'imagen' && /➡️ en Captures USDT: esta foto del pago \(42300 CLP · BancoEstado\)/.test(p.envios[0].texto) && /no pude leer la tasa de recibo de Chile en la hoja: NO se anotó el abono/.test(p.envios[0].texto) && !p.envios.flatMap(e => e.movimientos || []).length,
      'BancoEstado "42.3 USD" (eran 42.300 pesos chilenos): va a Captures; sin tasa de recibo de Chile en la hoja, NO se inventa el abono y se avisa', '-> ' + JSON.stringify(p.envios[0].texto));
  // otras fotos (cuenta, cedula, RST en foto): no van a Captures
  for (const f of [{ tipo: 'cuenta' }, { tipo: 'cedula' }, { tipo: 'rst', monto: 300, moneda: 'USD', banco: 'Banco Pichincha' }, { tipo: 'otra' }])
    chk(!capt(correr('', CONC({ modo: 'real', foto: f }))).length, 'foto de tipo "' + f.tipo + '": no va a Captures');
  // la MISMA foto mandada otra vez (misma huella en las ultimas 2 horas): no se pasa de nuevo ni se suma doble
  const SHA = { imageMessage: { caption: '', fileSha256: 'abcHUELLA123=' } };
  const f1 = entender('', { mensaje: SHA });
  chk(f1 && f1.datos.foto_sha === 'abcHUELLA123=', 'la foto guarda su huella (fileSha256)', '-> ' + JSON.stringify(f1 && f1.datos));
  const f2 = entender('', { mensaje: { imageMessage: { caption: '', fileSha256: { 0: 1, 1: 2, 2: 255 } } } });
  chk(f2 && f2.datos.foto_sha === Buffer.from([1, 2, 255]).toString('base64'), '...también cuando la huella llega como bytes');
  const antes = { id: 5, mensaje_id: 'VIEJA', tipo: 'captura', fecha_mensaje: new Date(new Date(ABIERTO).getTime() - 20 * 60000).toISOString(), datos: { foto_sha: 'abcHUELLA123=' } };
  p = correr('', CONC({ modo: 'real', foto: PAGO, extra: { mensaje: SHA }, recientes: [antes] }));
  chk(!capt(p).length && !sticker(p).length && !p.envios.flatMap(e => e.movimientos || []).length && p.envios.some(e => /Esta foto ya la había mandado a las 09:40/.test(e.texto || '')),
      'la MISMA foto 20 min después: no se pasa otra vez a Captures, no se suma doble y se avisa', '-> ' + JSON.stringify(p.envios.map(e => e.texto)));
  p = correr('', CONC({ modo: 'real', foto: PAGO, extra: { mensaje: SHA }, recientes: [Object.assign({}, antes, { datos: { foto_sha: 'OTRA' } })] }));
  chk(capt(p).length === 1, '...una foto DISTINTA sí se pasa');
  // LA FOTO DEL MISMO RETIRO no es un abono (Kelvin, 21/12): mismo banco y monto que un RST suyo de las ultimas 2 horas
  const RSTP = (min, monto, extra) => Object.assign({ id: 6, mensaje_id: 'RSTP', tipo: 'rst', autor_rol: 'cliente', autor_numero: f1.autor_numero, estado: 'publicado',
    fecha_mensaje: new Date(Date.parse(f1.fecha_mensaje) - min * 60000).toISOString(), datos: { registros: [{ tipo: 'rst', banco: 'Pichincha', monto_usd: monto }] } }, extra || {});
  const FR = tipo => ({ tipo, monto: 10, moneda: 'USD', banco: 'Banco Pichincha' });
  const movsF = q => q.envios.flatMap(e => e.movimientos || []);
  const conRst = (tipo, r, banco) => correr('', CONC({ modo: 'real', foto: Object.assign(FR(tipo), banco ? { banco } : {}), recientes: [r] }));
  p = conRst('comprobante', RSTP(20, 10));
  chk(!capt(p).length && !sticker(p).length && !movsF(p).length && p.envios.some(e => e.jid === AVISOS && /La tomé como la foto del retiro/.test(e.texto || '')),
      'foto (leída como pago) del mismo banco y monto que su RST: no suma, no va a Captures y se avisa', '-> ' + JSON.stringify(p.envios.map(e => e.texto)));
  p = conRst('rst', RSTP(20, 10));
  chk(!p.envios.some(e => e.jid === GRUPO.grupo_jid && /escrito/.test(e.texto || '')), '...leída como RST: ya lo mandó escrito, no se le pide otra vez', '-> ' + JSON.stringify(p.envios.map(e => e.texto)));
  chk(conRst('rst', RSTP(20, 10, { estado: 'falta_datos' })).envios.some(e => e.jid === GRUPO.grupo_jid), '...si el retiro escrito quedó incompleto, sí se le pide');
  chk(capt(conRst('comprobante', RSTP(20, 25))).length === 1, '...con OTRO monto es un pago normal');
  chk(capt(conRst('comprobante', RSTP(20, 10), 'Banco Guayaquil')).length === 1, '...de OTRO banco es un pago normal');
  chk(capt(conRst('comprobante', RSTP(180, 10))).length === 1, '...un retiro de hace 3 horas ya no cuenta');
  chk(capt(conRst('comprobante', RSTP(20, 10, { autor_numero: '593990000099' }))).length === 1, '...el retiro de OTRA persona no cuenta');
  // ---------- ¿ESE ES EL RETIRO CORREGIDO? (Kelvin, 21/12) ----------
  {
    const NUM = f1.autor_numero;
    const cuando = min => new Date(new Date(ABIERTO).getTime() - min * 60000).toISOString();
    // (el mensaje de ahora lleva su propia hora: la fila "vieja" se pone contra esa hora)
    const base = Date.parse(entender('hola').fecha_mensaje), hace = min => new Date(base - min * 60000).toISOString();
    const VIEJO = extra => Object.assign({ id: 60, mensaje_id: 'VIEJO1', tipo: 'rst', autor_rol: 'cliente', autor_numero: NUM, estado: 'publicado', grupo_destino: 'PICHINCHA', monto_usd: 200, banco: 'Pichincha',
      fecha_mensaje: hace(20), datos: { registros: [{ tipo: 'rst', banco: 'Pichincha', monto_usd: 200, datos: { codigos: ['1111'], telefono: '0990000004' } }] } }, extra || {});
    const FOTOF = (estado, extra) => Object.assign({ id: 61, mensaje_id: 'FOTO1', tipo: 'captura', autor_rol: 'cliente', autor_numero: NUM, estado, fecha_mensaje: hace(5), datos: {} }, extra || {});
    const NUEVO = ['Pichincha', 'Código: 5478', 'Teléfono: 0990000004', 'Monto: $200'].join(SALTO);
    const mv = (id, detalle, monto) => ({ id: 900, tipo: 'pago', forma: 'cuenta', monto_usd: monto === undefined ? 200 : monto, detalle, mensaje_id: id, fecha: hace(10) });
    const S = hoy => ({ saldo: { grupo_jid: GRUPO.grupo_jid, saldo_corrido: 200, hoy } });
    const RR = (texto, o) => correr(texto, Object.assign({ modo: 'real', saldo: S([]).saldo }, o || {}));
    const anul = q => q.envios.flatMap(e => e.anulaciones || []).map(a => a.mensaje_id);
    const alCli = q => clienteTxt(q).map(e => e.texto);
    const noCob = q => q.envios.filter(e => /NO COBRAR/.test(e.texto || ''));
    // 1) la foto: pregunta citandola
    let q = conRst('rst', RSTP(20, 10));
    chk(alCli(q).join() === '¿Ese es el retiro corregido?' && clienteTxt(q)[0].citar === q.fila.mensaje_id && clienteTxt(q)[0].estado_fila === 'foto_corregida', 'foto de un retiro ya escrito: "¿Ese es el retiro corregido?", citando la foto', '-> ' + JSON.stringify(alCli(q)));
    // 2) las respuestas
    q = RR('Sí', { recientes: [FOTOF('foto_corregida'), VIEJO()] });
    chk(alCli(q).length === 1 && /envíelo todo escrito/.test(alCli(q)[0]) && q.envios[0].fila_id === 61 && q.envios[0].estado_fila === 'foto_si', '"Sí": se lo pide escrito', '-> ' + JSON.stringify(alCli(q)));
    for (const t of ['pero ya está cobrado', 'Ese ya lo cobraron', 'no, ya fue cobrado', 'sí, ya está cobrado']){
      q = RR(t, { recientes: [FOTOF('foto_corregida'), VIEJO()] });
      chk(alCli(q).join() === 'Un asesor lo revisa en un momento 👍' && q.envios.some(e => e.jid === AVISOS && /YA ESTÁ COBRADO/.test(e.texto)), '"' + t + '": un asesor lo revisa + aviso', '-> ' + JSON.stringify(q.envios.map(e => e.texto)));
    }
    q = RR('no', { recientes: [FOTOF('foto_corregida'), VIEJO()] });
    chk(!alCli(q).length && q.envios.some(e => e.jid === AVISOS && /NO es un retiro corregido/.test(e.texto)) && q.envios[0].estado_fila === 'foto_no', '"no": al cliente nada, aviso al equipo');
    chk(!RR('ya está cobrado', { recientes: [VIEJO()] }).envios.length && !RR('sí', { recientes: [FOTOF('a_captures'), VIEJO()] }).envios.length, 'sin la pregunta de por medio, esas respuestas no hacen nada');
    chk(!RR('ya no lo cobraron', { recientes: [FOTOF('foto_corregida'), VIEJO()] }).envios.length, '"ya no lo cobraron" no es "ya está cobrado"');
    // (21/12) con saludo: la respuesta a "¿Ese es el retiro corregido?" le gana al saludo, y el saludo no cambia la fila ni su estado
    const filaEst = q => q.envios.map(e => [e.fila_id, e.estado_fila].join(':')).join('|');
    let q0 = RR('ya está cobrado', { recientes: [FOTOF('foto_corregida'), VIEJO()] });
    q = RR('Buenas, ya está cobrado', { recientes: [FOTOF('foto_corregida'), VIEJO()] });
    chk(alCli(q).join() === 'Buenos días 👋 Un asesor lo revisa en un momento 👍' && q.envios.some(e => e.jid === AVISOS && /YA ESTÁ COBRADO/.test(e.texto)) && filaEst(q) === filaEst(q0),
        '"Buenas, ya está cobrado": un asesor lo revisa (con el saludo delante) y la fila/estado quedan igual', '-> ' + JSON.stringify(q.envios.map(e => [e.texto, e.fila_id, e.estado_fila])));
    q0 = RR('no', { recientes: [FOTOF('foto_corregida'), VIEJO()] });
    q = RR('No, buenas tardes', { recientes: [FOTOF('foto_corregida'), VIEJO()] });
    const sal = q.envios.filter(e => /👋/.test(e.texto || ''));
    chk(alCli(q).join() === 'Buenas tardes 👋' && q.envios.some(e => e.jid === AVISOS && /NO es un retiro corregido/.test(e.texto)) && sal.length === 1
        && sal[0].fila_id === q.envios[q.envios.length - 2].fila_id && sal[0].estado_fila === 'foto_no' && q.envios.every(e => e.estado_fila === undefined || e.estado_fila === 'foto_no'),
        '"No, buenas tardes": aviso al equipo, el saludo sale al final y deja la foto en "foto_no"', '-> ' + JSON.stringify(q.envios.map(e => [String(e.texto).slice(0, 30), e.fila_id, e.estado_fila])));
    // 3) el retiro nuevo, con otro codigo y el mismo monto, despues de la pregunta
    const VIG = cobro => ({ id: 5, grupo_jid: DESTINOS.find(d => /pichincha/i.test(d.nombre)).grupo_jid, mensaje_id: 'PUBVIEJA', recibido_en: hace(20), resumen: 'Cliente Prueba · PICHINCHA 200$', cobro });
    for (const est of ['foto_corregida', 'foto_si']){
      q = RR(NUEVO, { recientes: [FOTOF(est), VIEJO()], vigPub: [VIG('pendiente')], saldo: S([mv('VIEJO1', 'RST Pichincha')]).saldo });
      chk(q.envios.some(e => e.mapa) && noCob(q).length === 1 && noCob(q)[0].citar === 'PUBVIEJA' && anul(q).join() === 'VIEJO1' && q.envios.some(e => e.citar === 'VIEJO1' && /quedó anulado/.test(e.texto) && e.fila_id === 60 && e.estado_fila === 'anulado')
        && q.envios.some(e => e.fila_id === 61 && e.estado_fila === 'foto_usada') && movsF(q).length === 1, 'retiro nuevo tras la pregunta (' + est + '): publica el nuevo, anula el viejo y NO COBRAR en el banco', '-> ' + JSON.stringify(q.envios.map(e => [e.etapa, e.texto, e.fila_id, e.estado_fila])) + JSON.stringify(anul(q)));
    }
    q = RR(NUEVO, { recientes: [FOTOF('foto_si'), VIEJO()], vigPub: [VIG('cobrado')], saldo: S([mv('VIEJO1', 'RST Pichincha')]).saldo });
    chk(!anul(q).length && !noCob(q).length && q.envios.some(e => e.mapa) && q.envios.some(e => /YA LO COBRARON/.test(e.texto || '')), '...si el viejo ya lo cobraron: no se anula, se avisa', '-> ' + JSON.stringify(q.envios.map(e => e.texto)));
    q = RR(NUEVO, { recientes: [FOTOF('foto_si'), VIEJO(), VIEJO({ id: 62, mensaje_id: 'VIEJO2', fecha_mensaje: hace(30) })], saldo: S([mv('VIEJO1', 'RST Pichincha')]).saldo });
    chk(!anul(q).length && !noCob(q).length, '...si hay dos viejos iguales: no adivina');
    q = RR(NUEVO, { recientes: [VIEJO()], saldo: S([mv('VIEJO1', 'RST Pichincha')]).saldo });
    chk(!anul(q).length && !noCob(q).length && q.envios.some(e => e.mapa), 'dos retiros iguales SIN foto ni "verificar": son dos, no se anula nada');
    q = RR(NUEVO, { recientes: [FOTOF('foto_no'), VIEJO()], saldo: S([mv('VIEJO1', 'RST Pichincha')]).saldo });
    chk(!anul(q).length, '...ni cuando dijo que NO era el corregido');
    q = RR(NUEVO.replace('$200', '$150'), { recientes: [FOTOF('foto_si'), VIEJO()], saldo: S([mv('VIEJO1', 'RST Pichincha')]).saldo });
    chk(!anul(q).length, '...ni con otro monto');
    // 4) el banco pidio verificar: el viejo ya quedo anulado, se cita y no se repite el NO COBRAR
    q = RR(NUEVO, { recientes: [VIEJO({ estado: 'verificar' })] });
    chk(!noCob(q).length && q.envios.some(e => e.mapa) && q.envios.some(e => e.citar === 'VIEJO1' && /quedó anulado/.test(e.texto)), 'tras "verificar", el reenvío cita el viejo como anulado y entra como nuevo', '-> ' + JSON.stringify(q.envios.map(e => e.texto)));
    const PUBV = n => ({ cliente_jid: GRUPO.grupo_jid, cliente_nombre: 'Cliente Prueba', id_msg_cliente: 'VIEJO1', banco: 'Pichincha', tipo: 'rst', fila_id: 60, destino: 'PICHINCHA', n_retiros: n });
    const banco = (t, n) => correr(t, { modo: 'real', grupo: BANCO_GRUPO, pub: PUBV(n), extra: { numero: '593990000003', cita: 'X1', id: 'OPE1' } });
    chk(JSON.stringify(banco('Verificar', 1).envios.flatMap(e => e.anulaciones || [])) === JSON.stringify([{ grupo_jid: GRUPO.grupo_jid, mensaje_id: 'VIEJO1' }]), 'el cobrador dice "Verificar": el abono viejo sale del saldo');
    chk(!banco('Verificar', 2).envios.some(e => e.anulaciones), '...pero no si el mensaje traía dos retiros');
    q = banco('Se dañó', 1);
    chk(q.envios.flatMap(e => e.anulaciones || []).map(a => a.mensaje_id).join() === 'VIEJO1' && q.envios.every(e => e.estado_fila === 'danado'), 'el cobrador dice "Se dañó": el abono también sale del saldo');
    chk(!banco('Se dañó', 2).envios.some(e => e.anulaciones), '...y tampoco si el mensaje traía dos retiros');
    // 5) la foto llego ANTES que el escrito
    q = RR(NUEVO, { recientes: [FOTOF('a_captures')], saldo: S([mv('FOTO1', 'foto de pago: Banco Pichincha ref 1')]).saldo });
    chk(anul(q).join() === 'FOTO1' && movsF(q).length === 1 && q.envios.some(e => /Ignoren esa foto en Captures/.test(e.texto || '')), 'foto sumada como pago y después el retiro escrito: sale el abono de la foto y queda el del retiro', '-> ' + JSON.stringify(q.envios.map(e => e.texto)));
    for (const [m, d] of [[mv('FOTO1', 'foto de pago: Banco Guayaquil'), 'otro banco'], [mv('FOTO1', 'foto de pago: Banco Pichincha', 150), 'otro monto'], [mv('OTRA9', 'foto de pago: Banco Pichincha'), 'foto que no es suya de las últimas 2 h']])
      chk(!anul(RR(NUEVO, { recientes: [FOTOF('a_captures')], saldo: S([m]).saldo })).length, '...con ' + d + ': no se toca');
  }
  // sin el grupo Captures en la tabla, o sin poder bajar la foto: se avisa para que la pase una persona
  p = correr('', CONC({ modo: 'real', foto: PAGO, destinos: DESTINOS }));
  chk(!capt(p).length && p.envios.some(e => e.etapa === 'aviso' && /no encontré el grupo Captures USDT/.test(e.texto)), 'sin el grupo Captures en la tabla: aviso para pasarla a mano');
  p = correr('', CONC({ modo: 'real', foto: PAGO, sinFoto: true }));
  chk(!capt(p).length && p.envios.some(e => e.etapa === 'aviso' && /No pude bajar la foto del pago/.test(e.texto)), 'si no se pudo bajar la foto: aviso para pasarla a mano');
  // lo que escribe el equipo (Kelvin / operadora) en el grupo del cliente nunca se pasa
  chk(!correr('', CONC({ modo: 'real', foto: PAGO, extra: { imagen: true, numero: '593980000000' } })).envios.length, 'una foto de alguien que no es el cliente: no se pasa');
  // el nodo Enviar sabe mandar la foto (sendMedia) y "Fallo la Cita?" manda el texto si la foto no sale
  const nodo = n => wf.nodes.find(x => x.name === n).parameters;
  chk(/sendMedia/.test(nodo('Enviar').url) && /mediatype: "image"/.test(nodo('Enviar').jsonBody) && /media: \$json\.base64/.test(nodo('Enviar').jsonBody), 'el nodo Enviar manda la foto con sendMedia');
  chk(/tipo === "imagen"/.test(nodo('Fallo la Cita?').conditions.boolean[0].value1), 'si la foto no sale, se manda su texto (Reenviar sin Cita)');
}

console.log('');
console.log('=== 39) AUDIOS en los grupos: la nota de voz se pasa a texto (Tomas / cobrador de SOLIDARIO, 08/12) ===');
{
  // a) "Poner Texto del Audio": cambia la nota de voz por lo que dijo, conservando lo que citaba
  const AUDIO = { audioMessage: { seconds: 10, contextInfo: { stanzaId: 'IDPUB1', quotedMessage: { conversation: 'Banco solidario 100\nCodigo 000000' } } } };
  const poner = (texto, mensaje) => new Function('$', '$json', code('Poner Texto del Audio'))(
    n => { if (n === 'Cuando lo Llama el Bot') return { first: () => ({ json: { grupo: GRUPO, data: { key: { id: 'A1' }, message: mensaje } } }) }; throw new Error('nodo inesperado: ' + n); },
    texto === null ? {} : { text: texto })[0].json;
  let p = poner('necesito el segundo código', AUDIO);
  chk(p.data.message.extendedTextMessage.text === 'necesito el segundo código' && p.data.message.extendedTextMessage.contextInfo.stanzaId === 'IDPUB1' && p.data.audio_transcrito.segundos === 10,
      'el audio pasa a texto y sigue citando lo mismo');
  p = poner('', AUDIO);
  chk(!!p.data.message.audioMessage && !p.data.audio_transcrito, 'si Whisper no entendio nada, sigue siendo un audio (como antes)');
  p = poner(null, { ephemeralMessage: { message: AUDIO } });
  chk(!!p.data.message.ephemeralMessage, 'sin respuesta de Whisper (fallo): no revienta');
  p = poner('pichincha 300', { ephemeralMessage: { message: AUDIO } });
  chk(p.data.message.extendedTextMessage.text === 'pichincha 300', 'un audio de los que se borran solos (temporal) tambien');

  // b) "Entender Mensaje" marca la fila como audio y la entiende igual que un texto
  const f = entender('Pichincha 300 teléfono 0990000009 código 1234', { audio: true });
  chk(f.datos.audio && f.datos.audio.segundos === 10 && reg0(f) && reg0(f).tipo === 'rst' && reg0(f).monto_usd === 300, 'un RST dictado por audio se entiende y queda marcado como audio', '-> ' + (reg0(f) || {}).tipo);

  // c) ENSAYO: un RST del cliente por audio -> la vista previa avisa que vino por audio
  let r = correr('Pichincha 300 teléfono 0990000009 código 1234', { extra: { audio: true } });
  chk(r.envios.length === 1 && r.envios[0].jid === AVISOS && /🎤 Vino por AUDIO/.test(r.envios[0].texto) && /revisa los números/.test(r.envios[0].texto), 'ENSAYO: la vista previa dice que vino por audio');
  // d) REAL: un RST dictado por audio NO sale solo (ni al banco ni al cliente): solo vista previa para el equipo
  r = correr('Pichincha 300 teléfono 0990000009 código 1234', { modo: 'real', extra: { audio: true } });
  chk(r.envios.length >= 1 && r.envios.every(e => e.jid === AVISOS) && /🎤 Vino por AUDIO/.test(r.envios.map(e => e.texto).join('\n')), 'REAL: lo que el cliente dicta por audio NO se publica solo', '-> ' + r.envios.map(e => e.etapa + '>' + DEST_DE(e.jid)).join(','));
  // (Kelvin, 15/12: ya no salen las vistas de ensayo) -> el retiro por audio sale como AVISO REAL, con lo que se habria publicado
  chk(r.envios.some(e => e.etapa === 'aviso' && e.jid === AVISOS && /mandó un retiro por AUDIO/.test(e.texto) && /Escuchen el audio/.test(e.texto) && /300/.test(e.texto))
      && !r.envios.some(e => e.etapa === 'banco' || e.etapa === 'cliente'), '   ...y sale como AVISO real (no como vista de ensayo) para que lo pase el equipo', '-> ' + r.envios.map(e => e.etapa).join(','));
  { const r3 = correr('buenos días, cómo están', { modo: 'real', extra: { audio: true } });
    chk(!r3.envios.some(e => e.etapa === 'aviso' && /retiro por AUDIO/.test(e.texto)), '   ...un audio que NO es un retiro no manda ese aviso', '-> ' + r3.envios.map(e => e.etapa).join(',')); }
  r = correr('Pichincha 300 teléfono 0990000009 código 1234', { modo: 'real' });
  chk(bancos(r).length === 1, '...el mismo RST escrito SI se publica (no cambio nada para el texto)');

  // e) El cobrador de SOLIDARIO pide el segundo codigo POR AUDIO
  const SOL = DESTINOS.find(d => d.nombre === 'SOLIDARIO');
  const SOL_GRUPO = { tipo: 'destino', nombre: 'SOLIDARIO', grupo_jid: SOL.grupo_jid, operadora_whatsapp: '593990000003' };
  const SOL_PUB = { cliente_jid: GRUPO.grupo_jid, cliente_nombre: 'Cliente Prueba', id_msg_cliente: 'MSGCLIENTE1', banco: 'Solidario', tipo: 'rst', fila_id: 55, destino: 'SOLIDARIO' };
  r = correr('Necesito el segundo código, por favor', { modo: 'real', grupo: SOL_GRUPO, pub: SOL_PUB, extra: { cita: 'IDPUB1', audio: true, numero: '593980000099' } });
  chk(r.envios.some(e => e.etapa === 'cliente' && e.texto === 'Por favor envíame de inmediato el código temporal que te acaba de llegar.'), 'REAL: el cobrador pide el segundo codigo por AUDIO -> se lo pide al cliente', '-> ' + r.envios.length);
  // ENSAYO (el bot no publico: no hay "pub"): igual se ve en avisos lo que haria
  r = correr('Necesito el segundo código, por favor', { grupo: SOL_GRUPO, pub: null, extra: { cita: 'IDPUB1', audio: true, numero: '593980000099' } });
  chk(r.envios.length === 1 && r.envios[0].jid === AVISOS && /segundo código/.test(r.envios[0].texto) && /🎤 por AUDIO/.test(r.envios[0].texto) && /En REAL el bot se la pediría al cliente/.test(r.envios[0].texto),
      'ENSAYO: el cobrador pide el segundo codigo (audio) -> se ve en avisos lo que haria', '-> ' + (r.envios[0] || {}).texto);
  r = correr('verifique ese código por favor', { grupo: SOL_GRUPO, pub: null, extra: { cita: 'IDPUB1', numero: '593980000099' } });
  chk(r.envios.length === 1 && /pide verificar/.test(r.envios[0].texto) && !/🎤/.test(r.envios[0].texto), 'ENSAYO: "verifique" por texto -> tambien se ve (sin la marca de audio)');
  r = correr('ok gracias', { grupo: SOL_GRUPO, pub: null, extra: { cita: 'IDPUB1', audio: true, numero: '593980000099' } });
  chk(r.envios.length === 0, 'ENSAYO: un "ok gracias" del cobrador no genera aviso');
  // 10/12: con el workflow en REAL (4 grupos), un RST que paso el EQUIPO (de un grupo que sigue en ensayo) sigue mostrando la vista previa
  r = correr('verifique ese código por favor', { modo: 'real', grupo: SOL_GRUPO, pub: null, extra: { cita: 'IDPUB1', numero: '593980000099' } });
  chk(r.envios.length === 1 && r.envios[0].jid === AVISOS && /pide verificar/.test(r.envios[0].texto) && !r.envios.some(e => e.etapa === 'cliente'),
      'REAL: el banco contesta a un RST que pasó el EQUIPO (grupo en ensayo) -> sigue saliendo la vista previa, sin escribirle a nadie', '-> ' + JSON.stringify(r.envios.map(e => [e.etapa, e.jid])));
}

console.log('');
console.log('=== 40) PEDIDO / RST BORRADO: "¿Lo anulamos?" (Tomas, 08/12) ===');
{
  const hace = min => new Date(Date.parse(ABIERTO) - min * 60000).toISOString();
  const luego = min => new Date(Date.parse(ABIERTO) - 30 * 60000 + min * 60000).toISOString();
  const PED = { id: 501, mensaje_id: 'ORIG1', grupo_jid: GRUPO.grupo_jid, fecha_mensaje: hace(30), tipo: 'beneficiario', autor_rol: 'cliente', estado: 'ensayo', monto_usd: 500,
                texto: 'Binance\nID 123 456 789\nMonto 500$', datos: { registros: [{ tipo: 'beneficiario', pais: 'USDT', monto_usd: 500 }] } };
  const RSTB = { id: 502, mensaje_id: 'ORIG2', grupo_jid: GRUPO.grupo_jid, fecha_mensaje: hace(30), tipo: 'rst', autor_rol: 'cliente', estado: 'ensayo', monto_usd: 100, banco: 'Pichincha',
                 texto: 'Pichincha 100\nCodigo 4321\nTel 0990000009', datos: { registros: [{ tipo: 'rst', banco: 'Pichincha', monto_usd: 100, datos: { codigos: ['4321'] } }] } };
  const BIN = ID('INTERNACIONAL');
  const PASADO = { id: 900, grupo_jid: BIN, mensaje_id: 'PASADO1', tipo: 'beneficiario', fecha_mensaje: luego(5), texto: 'Cliente Prueba\nBinance ID 123456789\n500', datos: {} };
  const COMP = { id: 901, grupo_jid: BIN, mensaje_id: 'COMP1', tipo: 'captura', fecha_mensaje: luego(9), texto: '', datos: { cita_id: 'PASADO1' } };
  const OTRA_FOTO = { id: 902, grupo_jid: BIN, mensaje_id: 'COMP2', tipo: 'captura', fecha_mensaje: luego(10), texto: '', datos: { cita_id: 'OTRA' } };
  const EN_PICH = { id: 903, grupo_jid: ID('PICHINCHA'), mensaje_id: 'PASADO2', tipo: 'rst', fecha_mensaje: luego(3), texto: 'Tlf 0990000009\nCodigo 4321\nMonto 100', datos: {} };
  const pendDe = o => ({ estado: 'pregunta', id: o.id, mensaje_id: o.mensaje_id, fecha_mensaje: o.fecha_mensaje, tipo: o.tipo, texto: o.texto, banco: o.banco || null,
                         monto_usd: o.monto_usd, autor_rol: 'cliente', estado_fila: o.estado, registros: o.datos.registros });
  const textos = r => r.envios.map(e => e.texto || '').join('\n');

  // a) "Entender Mensaje": el aviso de borrado es una fila aparte
  const fb = entender('', { borrado: true, id: 'ORIG1' });
  chk(fb && fb.mensaje_id === 'BORRADO-ORIG1' && fb.datos.borrado_id === 'ORIG1' && fb.tipo === 'otro', 'el borrado se anota como una fila aparte (BORRADO-<id>)', '-> ' + (fb && fb.mensaje_id));

  // b) pedido borrado sin pasar, con los PEDIDOS en ensayo (Kelvin, 10/12): nadie le pregunta al cliente -> se ANULA solo
  //    (caso Mario E: 4100$ por error, lo borro y lo mando de nuevo por 410$)
  const SALDO_PED = { saldo: { grupo_jid: GRUPO.grupo_jid, saldo_corrido: -500, hoy: [{ id: 1, fecha: hace(30), tipo: 'pedido', forma: 'rst', monto_usd: 500, detalle: 'BINANCE 500', mensaje_id: 'ORIG1' }] } };
  const ESPERA_B = { veces: [], pagosOtra: [], pedidosEspera: [{ mensaje_id: 'ORIG1', ts: Date.parse(ABIERTO) - 1800000, destino: 'BINANCE', jid: '1@g.us', textos: ['x'] }] };
  let r = correr('', Object.assign({ extra: { borrado: true, id: 'ORIG1' }, filaBorrada: PED, rastro: [], sinBanco: ESPERA_B }, SALDO_PED));
  chk(r.envios.length === 1 && r.envios[0].jid === AVISOS && /borró un pedido \(\d\d:\d\d\): USDT 500\$\nNo está pasado en ningún grupo: se ANULÓ solo \(sale del saldo: pedido 500\$\)/.test(r.envios[0].texto)
      && !/¿Lo anulamos\? Responde/.test(r.envios[0].texto), 'ENSAYO: borro un pedido sin pasar -> se ANULA solo (sin preguntarle a nadie)', '-> ' + (r.envios[0] || {}).texto);
  chk(JSON.stringify(r.envios[0].anulaciones) === JSON.stringify([{ grupo_jid: GRUPO.grupo_jid, mensaje_id: 'ORIG1' }]) && r.envios[0].fila_id === 501 && r.envios[0].estado_fila === 'anulado',
      '...sale del saldo y la fila queda "anulado"', '-> ' + JSON.stringify([r.envios[0].anulaciones, r.envios[0].fila_id, r.envios[0].estado_fila]));
  chk(!(r.envios[0].redisSet || []).some(x => /^borrPend:/.test(x.clave)) && (r.envios[0].redisSet || []).some(x => /^sinBanco:/.test(x.clave) && JSON.parse(x.valor).pedidosEspera.length === 0),
      '...no queda pregunta pendiente y sale de los pedidos que esperaban su pago');
  // igual en un grupo en REAL (los RST si son reales, los pedidos no): el aviso sale directo a avisos con la anulacion
  r = correr('', Object.assign({ modo: 'real', extra: { borrado: true, id: 'ORIG1' }, filaBorrada: PED, rastro: [] }, SALDO_PED));
  chk(r.envios.every(e => e.jid === AVISOS) && r.envios.some(e => /se ANULÓ solo/.test(e.texto || '') && (e.anulaciones || []).length === 1), 'grupo en REAL (pedidos en ensayo): tambien se anula solo, nada al cliente');
  // cuando los pedidos pasen a real, vuelve la pregunta al cliente
  r = correr('', Object.assign({ modo: 'real', pedidosModo: 'real', extra: { borrado: true, id: 'ORIG1' }, filaBorrada: PED, rastro: [] }, SALDO_PED));
  chk(!r.envios.some(e => e.anulaciones) && /Si dice SÍ → no lo encuentro pasado/.test(textos(r)), '(con PEDIDOS_MODO real: NO se anula solo, se pregunta "¿Lo anulamos?")');

  // (15/12, caso Yola) un RST INCOMPLETO (le faltaba el codigo) que el cliente borra y manda de nuevo bien: es una correccion.
  //  El reenvio (mismo telefono y monto) ya publicado NO es "ya anotado para cobrarlo": no se le pregunta "¿Lo anulamos?"
  for (const est of ['falta_datos', 'verificar']){
    const INC = Object.assign({}, RSTB, { id: 504, mensaje_id: 'ORIG4', estado: est, texto: 'Pichincha 100\nTel 0990000009', datos: { registros: [{ tipo: 'rst', banco: 'Pichincha', monto_usd: 100, datos: { codigos: [], telefono: '0990000009' } }] } });
    const rI = correr('', { modo: 'real', extra: { borrado: true, id: 'ORIG4' }, filaBorrada: INC, rastro: [EN_PICH] });
    chk(!/Lo anulamos|borró un retiro/.test(textos(rI)), 'RST incompleto (' + est + ', sin publicar) borrado y reenviado: no se pregunta "¿Lo anulamos?"', '-> ' + JSON.stringify(textos(rI)).slice(0, 200));
  }
  // c) ENSAYO, ya pasado en el grupo de Binance y con su comprobante: la vista previa sale con la foto del comprobante
  r = correr('', { extra: { borrado: true, id: 'ORIG1' }, filaBorrada: PED, rastro: [OTRA_FOTO, COMP, PASADO], fotoComp: true });
  chk(r.envios.length === 1 && /ya está pasado en INTERNACIONAL/.test(r.envios[0].texto) && /se le manda el comprobante \(la foto de abajo\)/.test(r.envios[0].texto)
      && /Pedido pagado/.test(r.envios[0].texto) && r.envios[0].tipo === 'imagen' && r.envios[0].base64 === 'Q09NUA==', 'ENSAYO: borro un pedido YA pasado -> la vista previa dice que no se anula y trae el comprobante', '-> ' + (r.envios[0] || {}).tipo);
  // sin comprobante citandolo
  r = correr('', { extra: { borrado: true, id: 'ORIG1' }, filaBorrada: PED, rastro: [OTRA_FOTO, PASADO] });
  chk(/no encontré comprobante citándolo/.test(textos(r)) && r.envios[0].tipo === 'texto', '...si nadie cito el pedido con el comprobante, lo dice');

  // d) lo que NO se pregunta
  chk(correr('', { extra: { borrado: true, id: 'ORIG1' }, filaBorrada: Object.assign({}, PED, { autor_rol: 'kelvin' }) }).envios.length === 0, 'un mensaje del equipo borrado: nada');
  chk(correr('', { extra: { borrado: true, id: 'ORIG1' }, filaBorrada: Object.assign({}, PED, { tipo: 'otro' }) }).envios.length === 0, 'un saludo borrado: nada');
  chk(correr('', { extra: { borrado: true, id: 'ORIG1' } }).envios.length === 0, 'algo borrado que el bot no tenia anotado: nada');
  chk(correr('', { extra: { borrado: true, id: 'ORIG1' }, filaBorrada: Object.assign({}, PED, { fecha_mensaje: hace(3 * 24 * 60) }) }).envios.length === 0, 'algo de hace 3 dias: nada');

  // e) REAL, un RST borrado: la pregunta sale al cliente y queda pendiente (borrPend)
  r = correr('', { modo: 'real', extra: { borrado: true, id: 'ORIG2' }, filaBorrada: RSTB, rastro: [] });
  const preg = r.envios.find(e => e.jid === GRUPO.grupo_jid);
  chk(preg && /Vimos que borraste este retiro: Pichincha 100\$/.test(preg.texto) && preg.redisSet && preg.redisSet[0].clave === 'borrPend:' + GRUPO.grupo_jid && JSON.parse(preg.redisSet[0].valor).mensaje_id === 'ORIG2'
      && r.envios.some(e => e.jid === AVISOS && /borró un retiro/.test(e.texto)), 'REAL: borro un RST -> se le pregunta y queda pendiente', '-> ' + r.envios.map(e => e.etapa).join(','));

  // f) REAL, contesta SI y NO estaba pasado: se anula (saldo y fila)
  r = correr('si', { modo: 'real', borrPend: pendDe(RSTB), rastro: [] });
  let cli = r.envios.find(e => e.jid === GRUPO.grupo_jid);
  chk(cli && cli.texto === 'Listo ✅ Ese retiro quedó anulado, no se va a cobrar.' && JSON.stringify(r.envios[0].anulaciones) === JSON.stringify([{ grupo_jid: GRUPO.grupo_jid, mensaje_id: 'ORIG2' }])
      && cli.fila_id === 502 && cli.estado_fila === 'anulado' && JSON.parse(cli.redisSet[0].valor).estado === 'usado', 'REAL: dice SI y no estaba pasado -> se anula (saldo + fila) y se borra la pregunta', '-> ' + JSON.stringify(r.envios.map(e => [e.texto, e.fila_id, e.estado_fila])));

  // g) REAL, contesta SI pero ya estaba en el grupo del banco: se le reescribe y no se anula
  r = correr('sí', { modo: 'real', borrPend: pendDe(RSTB), rastro: [EN_PICH] });
  chk(!r.envios.some(e => e.anulaciones) && /📝 Este es el retiro que borraste:\n\nPichincha 100/.test(textos(r)) && /Ese retiro ya fue pasado al banco, por eso no se puede anular\./.test(textos(r))
      && !r.envios.some(e => e.tipo === 'sticker'), 'REAL: dice SI pero ya estaba en el banco -> se le reescribe y NO se anula', '-> ' + r.envios.length);

  // h) pedido YA procesado: pedido reescrito + comprobante + sticker "Pedido pagado" (en REAL los pedidos siguen en vista previa)
  r = correr('si', { modo: 'real', borrPend: pendDe(PED), rastro: [PASADO, COMP], fotoComp: true });
  chk(r.envios.every(e => e.jid === AVISOS) && /📝 Este es el pedido que borraste/.test(textos(r)) && /la foto del comprobante/.test(textos(r)) && /sticker "Pedido pagado"/.test(textos(r))
      && /Ese pedido ya fue procesado, por eso no se puede anular\./.test(textos(r)), 'pedido ya procesado: reescrito + comprobante + sticker (vista previa en REAL)', '-> ' + textos(r).slice(0, 120));

  // i) contesta NO
  r = correr('no', { modo: 'real', borrPend: pendDe(RSTB), rastro: [] });
  chk(r.envios.some(e => e.texto === 'Perfecto 👍 Lo dejamos anotado como estaba.') && !r.envios.some(e => e.anulaciones), 'dice NO -> queda como estaba');
  // j) la pregunta ya se contesto (usado): un "si" despues no anula nada
  r = correr('si', { modo: 'real', borrPend: { estado: 'usado' }, rastro: [] });
  chk(!/anulado|Lo dejamos/.test(textos(r)), 'una pregunta ya contestada no se vuelve a usar');
}

console.log('');
console.log('=== 41) CANDADO: todo tipo que guarda el mayor lo acepta la tabla (la edicion se perdia por esto hasta el 08/12) ===');
{
  const sql = readFileSync('sql/mayor_fase1.sql', 'utf8');
  const m = sql.match(/tipo\s+text\s+not null default 'otro'\s*\n?\s*check \(tipo in \(([^)]*)\)\)/);
  const permitidos = m ? m[1].split(',').map(x => x.trim().replace(/'/g, '')) : [];
  chk(permitidos.includes('otro') && permitidos.length >= 5, 'se leyeron los tipos permitidos de sql/mayor_fase1.sql', '-> ' + permitidos.join(','));
  const filas = [
    ['texto', entender('hola, buenos dias')],
    ['RST', entender('Pichincha 300 teléfono 0990000009 código 1234')],
    ['pedido', entender('Banco de Venezuela\n0102 0123 4567 8901 2345\nMaria Perez\nV-12345678\n100$')],
    ['foto', entender('', { imagen: true })],
    ['audio sin transcribir', entender('', { mensaje: { audioMessage: { seconds: 5 } } })],
    ['edicion', entender('', { mensaje: { secretEncryptedMessage: { targetMessageKey: { id: 'X1' } } } })],
    ['borrado', entender('', { borrado: true, id: 'X2' })],
  ];
  for (const [nom, f] of filas) chk(!!f && permitidos.includes(f.tipo), 'un ' + nom + ' se guarda con un tipo que la tabla acepta', '-> ' + (f && f.tipo));
}

console.log('=== 42) CONTABILIDAD (Kelvin, 10/12): plantilla de efectivo de Ana, correo solo de Jesus y PROVEEDORES ===');
{
  const hace = min => new Date((1795000000 + n + 1) * 1000 - min * 60000).toISOString();     // contra la hora del PROXIMO mensaje de prueba
  // a) la plantilla "DOLARES EN VENEZUELA" sin monto, con un WhatsApp de EE.UU. (+1): es EFECTIVO (MONEY) y SIN monto
  const PLANTILLA = '🇻🇪 *REQUISITOS ENTREGA* 🇻🇪\n*DOLARES EN VENEZUELA*\n\n1. Envío monto: \n2. FOTO CEDULA:  \n3. número De quien recibe:\n04141234567 solo llamada\n\n+18612345678 solo WhatsApp\n\n4. Ciudad: Centro de Merida\n5. Quien envia: \n\n*Rellenar este SMS ⚠️*';
  const fa = entender(PLANTILLA);
  const ra = reg0(fa);
  chk(ra && ra.pais === 'Efectivo Venezuela' && ra.monto_usd === null, 'plantilla de efectivo con un WhatsApp +1: es EFECTIVO y sin monto (el 2 de "2. FOTO" no es el monto)', '-> ' + JSON.stringify(ra && [ra.pais, ra.monto_usd, ra.datos && ra.datos.monto_sin_moneda]));
  const r = correr(PLANTILLA.replace('Centro de Merida', 'Merida'));
  chk(/MONEY Venezuela/.test(r.envios.map(e => e.texto).join('\n')) && /Falta el monto/.test(r.envios.map(e => e.texto).join('\n')), '...y la vista previa dice MONEY y "Falta el monto" (se le pide con la plantilla)');
  // el monto sigue saliendo cuando SI esta
  const fb = reg0(entender(PLANTILLA.replace('1. Envío monto: ', '1. Envío monto: 800$')));
  chk(fb && fb.pais === 'Efectivo Venezuela' && fb.monto_usd === 800, 'la misma plantilla con "Envío monto: 800$" -> 800', '-> ' + (fb && fb.monto_usd));
  const fc = reg0(entender('Banco de Venezuela\n01020123456789012345\nMaria Perez\nV-12345678\nMonto: 300'));
  chk(fc && (fc.monto_usd === 300 || (fc.datos && fc.datos.monto_sin_moneda === 300)), '"Monto: 300" sigue saliendo', '-> ' + JSON.stringify(fc && [fc.monto_usd, fc.datos && fc.datos.monto_sin_moneda]));

  // b) Jesus: RST de 210$ y a los 12 min SOLO el correo -> pedido por 210 y se le confirma
  const SALDO_RST = { saldo_corrido: 210, hoy: [{ tipo: 'pago', forma: 'rst', monto_usd: 210, detalle: 'RST Pichincha', fecha: hace(12), mensaje_id: 'RST1' }] };
  let j = correr('zjesusrico@gmail.com', { saldo: SALDO_RST });
  const tj = j.envios.map(e => e.texto).join('\n');
  chk(/¿Este pedido es por los 210\$ de su RST\?/.test(tj) && j.envios.some(e => (e.movimientos || []).some(m => m.tipo === 'pedido' && m.monto_usd === 210)),
      'correo solo despues de un RST de 210$ -> pedido de 210 anotado y "¿Es por los 210$ de su RST?"', '-> ' + tj.slice(0, 200));
  // sin un pago reciente: el correo sigue esperando su cuenta / su monto (como antes)
  chk(correr('zjesusrico@gmail.com').envios.length === 0, 'un correo solo SIN pago reciente: no se anota nada (espera)');
  // el pago ya tiene su pedido: no se usa dos veces
  const SALDO_USADO = { saldo_corrido: 0, hoy: SALDO_RST.hoy.concat([{ tipo: 'pedido', monto_usd: 210, detalle: 'BINANCE 210', fecha: hace(5), mensaje_id: 'P1' }]) };
  chk(!correr('zjesusrico@gmail.com', { saldo: SALDO_USADO }).envios.some(e => (e.movimientos || []).some(m => m.tipo === 'pedido')), 'si ese RST ya tiene su pedido, el correo no se cuenta otra vez');

  // c) PROVEEDOR: no lleva saldo
  const PROV = Object.assign({}, GRUPO, { proveedor: true });
  const rp = correr('Pichincha 300 teléfono 0990000009 código 1234', { grupo: PROV });
  chk(rp.envios.length >= 1 && !rp.envios.some(e => (e.movimientos || []).length), 'PROVEEDOR: su RST se ve, pero no se anota en el saldo');
  chk(!correr('', { grupo: PROV, foto: { tipo: 'comprobante', monto: 100, moneda: 'USD' }, extra: { imagen: true } }).pasa, 'PROVEEDOR: su foto no se trata como el pago de un cliente');
  chk(!correr('', { grupo: PROV, extra: { borrado: true, id: 'X9' } }).pasa, 'PROVEEDOR: sus borrados no se preguntan');
}

console.log('=== 43) PEDIDOS "COMO EN REAL" PERO EN ENSAYO (Kelvin, 10/12): publicar, sticker o pregunta, y lo que espera su pago ===');
{
  const PAISES = ['BINANCE', 'ZELLE', 'VENEZUELA', 'COLOMBIA'].map((nombre, i) => ({ grupo_jid: '1203630000000043' + String(10 + i) + '@g.us', nombre, tipo: 'destino', activo: true }));
  const JID = nombre => PAISES.find(p => p.nombre === nombre).grupo_jid;
  const T0 = new Date(ABIERTO).getTime();
  const G = extra => Object.assign({}, GRUPO, { forma_pago: 'rst' }, extra || {});
  const SALDO = hoy => ({ saldo: { grupo_jid: GRUPO.grupo_jid, saldo_corrido: 0, hoy } });
  const mov = (tipo, monto, detalle, mensaje_id) => ({ id: 900 + (++n), fecha: new Date(T0 - 20 * 60000).toISOString(), tipo, forma: 'rst', monto_usd: monto, detalle, mensaje_id: mensaje_id || ('M' + n) });
  const CON = extra => Object.assign({ modo: 'real', destinos: DESTINOS.concat(PAISES), grupo: G() }, extra || {});
  const TRC = 'TQn9Y2khEsLJW1ChVWFMSMeRDow5KcbLSE';
  const PED = ['Binance TRC20', TRC, '150$'].join(SALTO);
  const PICH = ['Pichincha código: 5478', 'Teléfono: 0990000004', 'Monto: $200'].join(SALTO);
  const vistas = q => q.envios.filter(e => e.jid === AVISOS).map(e => e.texto || '').join('\n');
  // lo que sale de verdad POR EL PEDIDO (el sticker "RST Recibido" de un RST si sale en real: ese no cuenta)
  const fuera = q => q.envios.filter(e => e.jid !== AVISOS && (e.etapa === 'pedido_pais' || PAISES.some(p => p.grupo_jid === e.jid)
    || /pedido-aprobado|pedido-pagado|esperando-su-pago/.test(e.sticker || '') || /Zelle o para Binance|20 dígitos|Por dónde paga/.test(e.texto || '')));
  const estado = q => { const r = q.envios.flatMap(e => e.redisSet || []).filter(x => /^sinBanco:/.test(x.clave)).pop(); return r ? JSON.parse(r.valor) : null; };

  chk(/const PEDIDOS_MODO = 'ensayo'/.test(code('Decidir Publicacion')), 'el interruptor de los pedidos sigue en ENSAYO (lo cambia solo Kelvin)');

  // 1) ya pagado (pago de 200$ antes): en real lo PUBLICARIA en BINANCE (2 mensajes) + sticker "Pedido aprobado"... pero HOY solo vista previa
  let q = correr(PED, CON(SALDO([mov('pago', 200, 'RST Pichincha')])));
  let t = vistas(q);
  chk(fuera(q).length === 0, 'grupo en REAL: el pedido NO sale ni al grupo del pais ni al cliente (solo vista previa)', '-> ' + q.envios.map(e => e.etapa + '>' + (e.jid === AVISOS ? 'avisos' : e.jid)));
  chk(/🤖 En real: lo PUBLICA en BINANCE \(en 2 mensajes\) \(ya está pagado\)/.test(t) && /🤖 En real: ➡️ al cliente: sticker "Pedido aprobado"/.test(t),
      'pagado: "lo PUBLICA en BINANCE (en 2 mensajes)" + sticker "Pedido aprobado"', '-> ' + JSON.stringify(t.split(SALTO).filter(l => /🤖/.test(l))));
  // ...y con el interruptor en real, SI sale: los 2 mensajes a BINANCE y el sticker al cliente
  let r = correr(PED, CON(Object.assign({ pedidosModo: 'real' }, SALDO([mov('pago', 200, 'RST Pichincha')]))));
  const aB = r.envios.filter(e => e.etapa === 'pedido_pais');
  chk(aB.length === 2 && aB.every(e => e.jid === JID('BINANCE')) && /^CLIENTE PRUEBA$/m.test(aB[1].texto) && sticker(r).some(e => e.jid === GRUPO.grupo_jid && /pedido-aprobado/.test(e.sticker)),
      '(con PEDIDOS_MODO real: salen los 2 mensajes a BINANCE y el sticker al cliente)', '-> ' + r.envios.map(e => e.etapa + '>' + e.jid));
  // ...pero NUNCA en un grupo que no esta en real
  r = correr(PED, CON(Object.assign({ pedidosModo: 'real', grupo: G({ publicar: false }) }, SALDO([mov('pago', 200, 'RST Pichincha')]))));
  chk(r.envios.every(e => e.jid === AVISOS), '(con PEDIDOS_MODO real, un grupo con publicar = false sigue solo en vista previa)');

  // 2) sin pagar: sticker "Esperando su pago" y queda guardado para publicarlo cuando pague
  q = correr(PED, CON(SALDO([])));
  t = vistas(q);
  const est = estado(q);
  chk(fuera(q).length === 0 && /🤖 En real: ➡️ al cliente: sticker "Esperando su pago para procesar" \(se publica en BINANCE cuando pague\)/.test(t) && !/lo PUBLICA/.test(t),
      'sin pagar: sticker "Esperando su pago" (y no se publica)', '-> ' + JSON.stringify(t.split(SALTO).filter(l => /🤖/.test(l))));
  chk(est && est.pedidosEspera.length === 1 && est.pedidosEspera[0].jid === JID('BINANCE') && est.pedidosEspera[0].textos.length === 2 && est.pedidosEspera[0].mensaje_id,
      '...y queda guardado (Redis) con sus 2 mensajes para BINANCE', '-> ' + JSON.stringify(est && est.pedidosEspera.map(p => [p.destino, p.textos.length])));

  // 3) llega el pago que lo cubre: se publicaria el pedido guardado + sticker "Pedido aprobado"; el RST sale normal a su banco
  const ESPERA = { veces: [], pagosOtra: [], pedidosEspera: [{ mensaje_id: 'MPED1', ts: T0 - 20 * 60000, destino: 'BINANCE', jid: JID('BINANCE'), textos: ['DATOS DEL PEDIDO', '150\nCLIENTE PRUEBA\n145.5'] }] };
  q = correr(PICH, CON(Object.assign({ sinBanco: ESPERA }, SALDO([mov('pedido', 150, 'BINANCE 150 → 145.50', 'MPED1')]))));
  t = vistas(q);
  chk(bancos(q).length === 1 && fuera(q).length === 0, 'pago que cubre un pedido: el RST sale a su banco, el pedido NO (vista previa)', '-> ' + q.envios.map(e => e.etapa));
  chk(/🤖 En real: lo PUBLICA en BINANCE \(en 2 mensajes\) \(el pedido de las \d\d:\d\d, que esperaba este pago\):\nDATOS DEL PEDIDO\n— — —\n150\nCLIENTE PRUEBA\n145\.5/.test(t) && /sticker "Pedido aprobado"/.test(t),
      '...la vista previa muestra los 2 mensajes guardados que se publicarian + sticker "Pedido aprobado"', '-> ' + JSON.stringify(t.split(SALTO).filter(l => /🤖/.test(l))));
  chk(estado(q) && estado(q).pedidosEspera.length === 0, '...y se borra de los que esperan');
  r = correr(PICH, CON(Object.assign({ sinBanco: ESPERA, pedidosModo: 'real' }, SALDO([mov('pedido', 150, 'BINANCE 150 → 145.50', 'MPED1')]))));
  chk(r.envios.filter(e => e.etapa === 'pedido_pais' && e.jid === JID('BINANCE')).map(e => e.texto).join('|') === 'DATOS DEL PEDIDO|150\nCLIENTE PRUEBA\n145.5' && sticker(r).some(e => e.citar === 'MPED1' && /pedido-aprobado/.test(e.sticker)),
      '(con PEDIDOS_MODO real: publica lo guardado y el sticker cita el pedido)');
  // un pago que NO alcanza: no publica nada
  q = correr(PICH, CON(Object.assign({ sinBanco: ESPERA }, SALDO([mov('pedido', 500, 'BINANCE 500', 'MPED1')]))));
  chk(!/lo PUBLICA/.test(vistas(q)) && estado(q) === null, 'si el pago no alcanza: no publica nada y lo guardado sigue igual');
  // pedido de antes (sin texto guardado): lo pasa el equipo
  q = correr(PICH, CON(SALDO([mov('pedido', 150, 'BINANCE 150 → 145.50', 'MVIEJO')])));
  chk(/🤖 En real: con este pago ya pasaría el pedido de las \d\d:\d\d \(BINANCE 150 → 145\.50\), pero no lo tengo listo para publicar/.test(vistas(q)), 'pedido sin texto guardado: lo dice y lo pasa el equipo');

  // 4) con duda: NO se publica; se le pregunta al cliente (citando su pedido)
  q = correr(['pagos.prueba@example.com', 'Ana Prueba', '200$'].join(SALTO), CON(SALDO([mov('pago', 300, 'RST Pichincha')])));
  t = vistas(q);
  chk(fuera(q).length === 0 && /🤖 En real: ➡️ al cliente \(citando su pedido\): "¿Este pedido es para Zelle o para Binance\?"/.test(t) && /🤖 En real: NO se publica todavía \(espera lo que conteste el cliente\)/.test(t) && !/lo PUBLICA/.test(t),
      'correo sin decir Zelle o Binance: le pregunta y NO publica (aunque este pagado)', '-> ' + JSON.stringify(t.split(SALTO).filter(l => /🤖/.test(l))));
  q = correr(['Banco de Venezuela', '0102000000000000001', 'Maria Prueba', 'CI 10000001', '100$', 'Bs 101.898,50'].join(SALTO), CON(SALDO([mov('pago', 300, 'RST Pichincha')])));
  t = vistas(q);
  chk(/🤖 En real: ➡️ al cliente \(citando su pedido\): "La cuenta de Venezuela debe tener 20 dígitos/.test(t) && !/lo PUBLICA/.test(t), 'cuenta de Venezuela de 19 digitos: le pide revisarla y NO publica', '-> ' + JSON.stringify(t.split(SALTO).filter(l => /🤖/.test(l))));

  // 5) fiado del dia: se publica + sticker "Pedido aprobado" (el pedido esta aprobado, aunque se cobre despues)
  q = correr(PED, CON(Object.assign({ grupo: G({ permite_fiado: true, limite_fiado_usd: 2000 }) }, SALDO([]))));
  t = vistas(q);
  chk(/🤖 En real: lo PUBLICA en BINANCE \(en 2 mensajes\) \(fiado del día\)/.test(t) && /sticker "Pedido aprobado"/.test(t) && !/Esperando su pago/.test(t), 'fiado del dia: lo publica + sticker "Pedido aprobado"', '-> ' + JSON.stringify(t.split(SALTO).filter(l => /🤖/.test(l))));

  // 8) no se sabe COMO PAGA (Kelvin, 10/12: no se supone RST, se le pregunta al cliente)
  q = correr(PED, CON(Object.assign({ grupo: G({ forma_pago: null }) }, SALDO([]))));
  t = vistas(q);
  chk(fuera(q).length === 0 && /🤖 En real: ➡️ al cliente \(citando su pedido\): "¿Por dónde paga este pedido\? ¿Con qué método paga\?"/.test(t) && /NO se publica todavía/.test(t) && !/lo PUBLICA|Esperando su pago/.test(t),
      'no se sabe si paga con RST o por cuenta: le pregunta "¿Por dónde paga...?" y NO publica', '-> ' + JSON.stringify(t.split(SALTO).filter(l => /🤖/.test(l))));
  // ...pero en el EFECTIVO (MONEY) la forma no cambia el precio: no se pregunta
  chk(!/Por dónde paga/.test(code('Decidir Publicacion').match(/const sinFormaP = [^\n]*/)[0]) && /caja !== 'MONEY'/.test(code('Decidir Publicacion').match(/const sinFormaP = [^\n]*/)[0]), '(en el efectivo, la recarga y el recibo no se pregunta como paga)');

  // 6) PROVEEDOR: no lleva saldo, no se decide solo
  q = correr(PED, CON(Object.assign({ grupo: G({ proveedor: true }) }, SALDO([]))));
  chk(/🤖 En real: es de un PROVEEDOR/.test(vistas(q)) && !/lo PUBLICA|Esperando su pago/.test(vistas(q)), 'PROVEEDOR: no publica ni manda sticker (lo pasa el equipo)');
  // 7) en un grupo en ENSAYO (publicar = false) se ve igual la vista previa "🤖 En real"
  q = correr(PED, CON(Object.assign({ grupo: G({ publicar: false }) }, SALDO([mov('pago', 200, 'RST Pichincha')]))));
  chk(q.envios.every(e => e.jid === AVISOS) && /🤖 En real: lo PUBLICA en BINANCE/.test(vistas(q)), 'grupo en ensayo: misma vista previa "🤖 En real"');
}

console.log('');
console.log('=== 44) REVISION DEL 10/12: ABONO EN EFECTIVO entregado a alguien del equipo y el corte cuenta los GASTOS aparte ===');
{
  // 1) el lector
  const ae = t => (((entender(t) || {}).datos) || {}).abono_efectivo || null;
  const pz = t => (((entender(t) || {}).datos) || {}).pieza || null;
  let a = ae('Ya te dejé con Ana 300$');
  chk(a && a.monto_usd === 300 && a.quien === 'Ana' && !pz('Ya te dejé con Ana 300$'), '"Ya te dejé con Ana 300$": abono en efectivo de 300$ a Ana (y ya no es un pedazo de pedido)', '-> ' + JSON.stringify(a));
  a = ae('Entrega Rosa 50$');
  chk(a && a.monto_usd === 50 && a.quien === 'Rosa', '"Entrega Rosa 50$": abono de 50$', '-> ' + JSON.stringify(a));
  a = ae('le entregué a Rosa 120 dolares');
  chk(a && a.monto_usd === 120, '"le entregué a Rosa 120 dolares": abono de 120$', '-> ' + JSON.stringify(a));
  for (const t of ['Pedido USDT 300$', 'Te pase 1000 $ total', 'Monto de entrega: $100', 'le deje con usted 100$', 'Ya te deje con Ana?', 'Ya te deje con Ana', 'Entrega Rosa 50.000 pesos'])
    chk(!ae(t), 'NO es abono en efectivo: "' + t + '"');
  // 2) lo que hace (REAL): sticker "Abono recibido, gracias", texto a Captures con el nombre, y suma al saldo
  const CAPT = { grupo_jid: '120363000000000099@g.us', nombre: 'Captures USDT', tipo: 'destino', activo: true };
  const CONC = extra => Object.assign({ destinos: DESTINOS.concat([CAPT]), saldo: { saldo: { grupo_jid: GRUPO.grupo_jid, saldo_corrido: 0, hoy: [] } } }, extra || {});
  let p = correr('Ya te dejé con Ana 300$', CONC({ modo: 'real' }));
  const st = sticker(p), cap = p.envios.filter(e => e.etapa === 'captures');
  chk(p.pasa && st.length === 1 && /sticker-abono-recibido-gracias\.webp$/.test(st[0].sticker) && st[0].jid === GRUPO.grupo_jid,
      'REAL: al cliente le llega el sticker "Abono recibido, gracias"', '-> ' + JSON.stringify(p.envios.map(e => [e.etapa, e.tipo, e.jid])));
  chk(cap.length === 1 && cap[0].jid === CAPT.grupo_jid && cap[0].tipo === 'texto' && /^CLIENTE PRUEBA\n💵 Efectivo: 300\$ \(entregado a Ana\)$/.test(cap[0].texto),
      '...y a Captures USDT: "CLIENTE PRUEBA / 💵 Efectivo: 300$ (entregado a Ana)"', '-> ' + JSON.stringify(cap.map(e => e.texto)));
  chk(cap[0].capturaPub && cap[0].capturaPub.id_msg_cliente === p.fila.mensaje_id && /^300\$ en efectivo/.test(cap[0].capturaPub.detalle), '...y sabe de qué mensaje del cliente es (31/12)', '-> ' + JSON.stringify(cap[0].capturaPub));
  chk(p.envios.flatMap(e => e.movimientos || []).some(m => m.tipo === 'pago' && m.monto_usd === 300 && m.forma === null && /efectivo entregado a Ana/.test(m.detalle)), '...y el abono suma al saldo (pago de 300$)');
  // ENSAYO: nada sale al cliente ni a Captures
  p = correr('Ya te dejé con Ana 300$', CONC());
  chk(p.envios.every(e => e.jid !== CAPT.grupo_jid && e.jid !== GRUPO.grupo_jid) && p.envios.some(e => /sticker "Abono recibido, gracias"/.test(e.texto || '') && /➡️ en Captures USDT:/.test(e.texto || '')),
      'ENSAYO: solo la vista previa en avisos (sticker + Captures)', '-> ' + JSON.stringify(p.envios.map(e => [e.jid, (e.texto || '').slice(0, 80)])));
  // PROVEEDOR: nada
  p = correr('Ya te dejé con Ana 300$', CONC({ modo: 'real', grupo: Object.assign({}, GRUPO, { proveedor: true }) }));
  chk(!p.pasa || !p.envios.some(e => e.etapa === 'captures' || e.tipo === 'sticker'), 'PROVEEDOR: ni sticker ni Captures');
  // 3) el corte: los gastos aparte
  const COB = { tipo: 'destino', nombre: '🪪COBROS💳', grupo_jid: '120363000000000990@g.us', operadora_whatsapp: '593990000003', publicar: false };
  p = correr('Reporte hasta aquí', { grupo: COB, extra: { numero: '593990000077' }, corte: { cobrador: COB.grupo_jid, n_rst: 4, total_usd: 920, detalle: { n_gastos: 2, cobradores: [
    { cobrador: '593990000078', nombre: 'Pedro', n_rst: 2, n_gastos: 0, total_usd: 990 }, { cobrador: '593990000077', nombre: 'Carlos Prueba', n_rst: 2, n_gastos: 2, total_usd: -70 }] } } });
  let t = (p.envios[0] || {}).texto || '';
  chk(/Pedro: 990\$ \(2 RST\)/.test(t) && /Carlos Prueba: -70\$ \(2 gastos\)/.test(t) && /Total corte: 920\$ \(2 RST \+ 2 gastos\)/.test(t), 'corte: "Carlos Prueba: -70$ (2 gastos)" y "Total corte: 920$ (2 RST + 2 gastos)"', '-> ' + JSON.stringify(t));
  p = correr('Reporte hasta aquí', { grupo: COB, extra: { numero: '593990000077' }, corte: { cobrador: COB.grupo_jid, n_rst: 3, total_usd: 300, detalle: { n_gastos: 1, cobradores: [{ cobrador: '593990000077', nombre: 'Carlos Prueba', n_rst: 3, n_gastos: 1, total_usd: 300 }] } } });
  chk(/Carlos Prueba: 300\$ \(2 RST \+ 1 gasto\)/.test((p.envios[0] || {}).texto || ''), '...un gasto: "(2 RST + 1 gasto)"');
  p = correr('Reporte hasta aquí', { grupo: COB, extra: { numero: '593990000077' }, corte: { cobrador: COB.grupo_jid, n_rst: 4, total_usd: 1129, detalle: { cobradores: [{ cobrador: '593990000077', nombre: 'Carlos Prueba', n_rst: 4, total_usd: 1129 }] } } });
  chk(/Carlos Prueba: 1129\$ \(4 RST\)/.test((p.envios[0] || {}).texto || ''), '...sin n_gastos (la vista vieja): queda como antes');
}

console.log('=== 45) LA SUMA DEL COBRADOR vs LA DEL BOT (Kelvin, 10/12): avisa en avisos solo si NO cuadra ===');
{
  const PICH = Object.assign({}, BANCO_GRUPO, { publicar: false });
  const JC = '593990000077', OTRO = '593990000088';
  // la hora del PROXIMO mensaje de prueba (evento() usa messageTimestamp = 1795000000 + n) y un mensaje reciente del grupo "min" minutos antes
  const tSig = () => (1795000000 + n + 1) * 1000;
  const hace = (min, texto, extra) => Object.assign({ id: Math.round(min * 1000) + 1, mensaje_id: 'R' + texto.replace(/\W/g, '') + min, fecha_mensaje: new Date(tSig() - min * 60000).toISOString(),
                                                    autor_rol: 'otro', autor_numero: JC, tipo: 'otro', texto, datos: { autor_nombre: 'Carlos Prueba' } }, extra || {});
  const corteBot = (fila, total, extra) => Object.assign({ tipo: 'corte', mensaje_id: fila.mensaje_id, t: Date.parse(fila.fecha_mensaje), dia: fila.fecha_mensaje.slice(0, 10),
                                                          autor: '990000077', banco: 'PICHINCHA', hora: '6:39 pm', total, n: 3, detalle: '3 RST' }, extra || {});
  // (el reloj de la prueba = la hora del mensaje: el bot descarta lo anotado hace mas de 18 h)
  const suma = (texto, o) => correr(texto, Object.assign({ grupo: PICH, extra: { numero: JC }, hora: new Date(tSig()).toISOString() }, o || {}));
  const avisos = r => r.envios.filter(e => /NO CUADRA/.test(e.texto || ''));
  // 1) la suma que contesta el corte
  let C1 = hace(1, 'Corte');
  let p = suma('1.490$ ✅🚛', { recientes: [C1], sinBanco: { cortesBot: [corteBot(C1, 1490)] } });
  chk(p.pasa && !p.envios.length, 'la suma de Carlos Prueba CUADRA con la del bot: no se dice nada', '-> ' + JSON.stringify(p.envios.map(e => e.texto)));
  C1 = hace(1, 'Corte');
  p = suma('1.500$ ✅🚛', { recientes: [C1], sinBanco: { cortesBot: [corteBot(C1, 1490)] } });
  let t = (avisos(p)[0] || {}).texto || '';
  console.log('     ' + t.split(SALTO).join(SALTO + '     '));
  chk(/⚠️ El corte de PICHINCHA \(6:39 pm\) NO CUADRA:\n• Bot: 1490\$ \(3 RST\)\n• Alguien escribió: 1500\$\nDiferencia: 10\$ \(el cobrador tiene más\)\. Revisen qué RST falta o sobra\./.test(t),
      'NO cuadra: aviso con la suma del bot, la del cobrador y la diferencia', '-> ' + JSON.stringify(t));
  chk(p.envios.every(e => e.jid === AVISOS), '...y solo en avisos (al cobrador no se le dice nada)');
  // 2) los formatos del cobrador
  for (const [txt, v] of [['2,160$', '2160'], ['2.581,25$ ✅🚛', '2581.25'], ['6,126.25$$ ✅', '6126.25'], ['311.25$', '311.25'], ['✅ 950$', '950'], ['$500', '500']]) {
    C1 = hace(1, 'Corte');
    p = suma(txt, { recientes: [C1], sinBanco: { cortesBot: [corteBot(C1, 1)] } });
    chk(new RegExp('escribió: ' + v.replace('.', '\\.') + '\\$').test((avisos(p)[0] || {}).texto || ''), 'formato "' + txt + '" = ' + v, '-> ' + JSON.stringify(p.envios.map(e => e.texto)));
  }
  // 3) lo que NO es la suma del cobrador
  for (const txt of ['140$ Luis', '-6$', '-4$ Dario', '500 300$', 'Corte', '1490']) {
    C1 = hace(1, 'Corte');
    chk(!avisos(suma(txt, { recientes: [C1], sinBanco: { cortesBot: [corteBot(C1, 1)] } })).length, '"' + txt + '" no es su suma');
  }
  C1 = hace(1, 'Corte');
  chk(!suma('1.500$', { extra: { fromMe: true, numero: '' }, recientes: [C1], sinBanco: { cortesBot: [corteBot(C1, 1)] } }).pasa, 'lo de Kelvin no es la suma de un cobrador');
  chk(!correr('1.500$ ✅', { extra: { numero: JC } }).envios.some(e => /NO CUADRA/.test(e.texto || '')), 'en el grupo de un CLIENTE no es la suma de un cobrador');
  // 4) cual corte contesta
  C1 = hace(1, 'Corte');
  chk(!avisos(suma('1.500$', { recientes: [C1] })).length, 'si el bot no anoto ese corte (llego antes de guardarse): no compara');
  C1 = hace(1, 'Corte', { autor_numero: OTRO });
  chk(!avisos(suma('1.500$', { recientes: [C1], sinBanco: { cortesBot: [corteBot(C1, 1490, { autor: '990000088' })] } })).length, 'el corte lo pidio OTRO cobrador: no compara');
  C1 = hace(3, 'Corte');
  let S1 = hace(2, '1.490$ ✅🚛');
  chk(!avisos(suma('2,490$ ✅', { recientes: [C1, S1], sinBanco: { cortesBot: [corteBot(C1, 1490)] } })).length, 'la 2da suma despues del corte (ej. el total del dia) no se compara con el corte');
  C1 = hace(25, 'Corte');
  chk(!avisos(suma('1.500$', { recientes: [C1], sinBanco: { cortesBot: [corteBot(C1, 1490)] } })).length, 'un corte de hace mas de 20 min: no compara');
  // dos "corte" seguidos sin suma en medio: su suma es la de los dos
  C1 = hace(3, 'Corte'); let C2 = hace(2, 'Corte');
  const dos = { recientes: [C1, C2], sinBanco: { cortesBot: [corteBot(C1, 1490), corteBot(C2, 0, { n: 0, detalle: 'no hay cobros en este corte' })] } };
  chk(!avisos(suma('1.490$', dos)).length, 'dos "corte" seguidos (1490 + 0): la suma 1.490$ cuadra');
  C1 = hace(3, 'Corte'); C2 = hace(2, 'Corte');
  t = (avisos(suma('1.600$', { recientes: [C1, C2], sinBanco: { cortesBot: [corteBot(C1, 1490), corteBot(C2, 0, { n: 0 })] } }))[0] || {}).texto || '';
  chk(/Bot: 1490\$ \(2 cortes: 1490\$ \+ 0\$\)/.test(t), '...y si no cuadra lo dice', '-> ' + JSON.stringify(t));
  // un corte de SOLO GASTOS: el cobrador los resta de su corte anterior ("3.620$" y despues "3.615$")
  const gastos = () => { const C0 = hace(60, 'Reporte'), S0 = hace(59, '3,620$ ✅🚛'), G = hace(2, 'Reporte');
    return { recientes: [C0, S0, G], sinBanco: { cortesBot: [corteBot(C0, 3620, { n: 6 }), corteBot(G, -5, { n: 1, detalle: '1 gasto' })] } }; };
  chk(!avisos(suma('3.615$ ✅🚛', gastos())).length, 'corte de solo gastos (-5$): 3620 - 5 = 3615 cuadra');
  t = (avisos(suma('3.700$', gastos()))[0] || {}).texto || '';
  chk(/Bot: 3615\$ \(corte anterior 3620\$ - 5\$ de gastos\)/.test(t), '...y si no cuadra muestra la cuenta', '-> ' + JSON.stringify(t));
  // 5) el CIERRE DEL DIA
  const cierreBot = (fila, total, extra) => corteBot(fila, total, Object.assign({ tipo: 'cierre', hora: '', detalle: 'RST cobrados hoy: 8' }, extra || {}));
  let X = hace(1, 'Cierre del día');
  chk(!avisos(suma('3,220$ ✅', { recientes: [X], sinBanco: { cortesBot: [cierreBot(X, 3220)] } })).length, 'cierre: el total del cobrador cuadra');
  X = hace(1, 'Cierre del día');
  t = (avisos(suma('3,300$ ✅', { recientes: [X], sinBanco: { cortesBot: [cierreBot(X, 3220)] } }))[0] || {}).texto || '';
  chk(/⚠️ El cierre del día de PICHINCHA NO CUADRA:\n• Bot: 3220\$ \(RST cobrados hoy: 8\)\n• Alguien escribió: 3300\$/.test(t), 'cierre: si no cuadra, avisa', '-> ' + JSON.stringify(t));
  X = hace(1, 'Cierre del día');
  chk(!avisos(suma('3,300$ ✅', { recientes: [X], sinBanco: { cortesBot: [cierreBot(X, 3220, { yaComparado: true })] } })).length, 'cierre ya comparado con la suma de antes: no compara otra vez');
  X = hace(1, 'Cierre del día', { autor_rol: 'kelvin', autor_numero: null });
  chk(avisos(suma('3,300$ ✅', { recientes: [X], sinBanco: { cortesBot: [cierreBot(X, 3220, { autor: '', equipo: true })] } })).length === 1, 'cierre pedido por Kelvin: vale la suma de cualquier cobrador');
  // el cierre en si: anota su suma y compara la que el cobrador escribio ANTES de pedirlo (no la que contesto un corte)
  const CIERRE = (rst) => ({ corte: { n_rst: 8, total_usd: rst, detalle: { cortes: [{ n: 1, hora: '18:39', cobrador: 'Carlos Prueba', total: 2490, n_rst: 8 }], suma_cortes: 2490, sin_cortar_usd: 0, sin_cortar_rst: 0, rst_dia_usd: rst, rst_dia_n: 8 } } });
  const antesDelCierre = () => ({ recientes: [hace(8, 'Corte'), hace(7.9, '500$ ✅🚛'), hace(3, '2,490$ ✅')] });
  p = suma('Corte del día', Object.assign(antesDelCierre(), CIERRE(2490)));
  const rs = p.envios.flatMap(e => e.redisSet || []).filter(r => r.clave === 'sinBanco:' + PICH.grupo_jid);
  const cb = rs.length ? JSON.parse(rs[rs.length - 1].valor).cortesBot : [];
  chk(!avisos(p).length && /CIERRE DEL DÍA/.test(p.envios[0].texto) && cb.length === 1 && cb[0].tipo === 'cierre' && cb[0].total === 2490 && cb[0].yaComparado === true,
      'cierre: el total que escribio antes ("2,490$") cuadra; el bot anota su suma (ya comparada)', '-> ' + JSON.stringify(cb));
  p = suma('Corte del día', Object.assign(antesDelCierre(), CIERRE(2400)));
  t = p.envios[0].texto;
  chk(/CIERRE DEL DÍA[\s\S]*⚠️ El cierre del día de PICHINCHA NO CUADRA:\n• Bot: 2400\$ \(RST cobrados hoy: 8\)\n• Carlos Prueba escribió: 2490\$/.test(t), '...y si no cuadra, el aviso va despues del cierre', '-> ' + JSON.stringify(t));
  p = suma('Cierre del día', Object.assign({ recientes: [hace(9, 'Corte'), hace(8, '300$ ✅🚛')] }, CIERRE(600)));
  const cb2 = JSON.parse((p.envios.flatMap(e => e.redisSet || []).filter(r => r.clave === 'sinBanco:' + PICH.grupo_jid).pop() || { valor: '{}' }).valor).cortesBot || [];
  chk(!avisos(p).length && cb2.length === 1 && !cb2[0].yaComparado, 'cierre: la suma que contesto un corte ("300$") no es el total del dia: espera la que venga', '-> ' + JSON.stringify(cb2));
  // 6) el corte anota su suma (tambien el de 0$)
  p = suma('Corte', { corte: { cobrador: PICH.grupo_jid, n_rst: 3, total_usd: 1490, detalle: { cobradores: [{ cobrador: JC, nombre: 'Carlos Prueba', n_rst: 3, total_usd: 1490 }] } } });
  const cb3 = JSON.parse((p.envios.flatMap(e => e.redisSet || []).filter(r => r.clave === 'sinBanco:' + PICH.grupo_jid).pop() || { valor: '{}' }).valor).cortesBot || [];
  chk(cb3.length === 1 && cb3[0].tipo === 'corte' && cb3[0].total === 1490 && cb3[0].autor === '990000077' && cb3[0].detalle === '3 RST',
      'el corte anota la suma del bot en sinBanco:<grupo del banco>', '-> ' + JSON.stringify(cb3));
  p = suma('Corte', { corte: {} });
  const cb4 = JSON.parse((p.envios.flatMap(e => e.redisSet || []).filter(r => r.clave === 'sinBanco:' + PICH.grupo_jid).pop() || { valor: '{}' }).valor).cortesBot || [];
  chk(cb4.length === 1 && cb4[0].total === 0, '...tambien el corte de 0$', '-> ' + JSON.stringify(cb4));
  // 7) "Redis Leer Sin Banco" lee la llave tambien en los grupos de bancos
  const nodoR = nodo(wf, 'Redis Leer Sin Banco');
  chk(/\['cliente', 'destino'\]/.test(nodoR.parameters.key), '"Redis Leer Sin Banco" tambien lee en los grupos de bancos');
}

console.log('');
console.log('=== 46) "NO COBRAR" (Kelvin, 12/12): un retiro que el bot YA publico y el cliente lo edita o lo borra ===');
{
  // Caso real (Mario E, 12/12): el RCT de LUIS 500$ se publico en PICHINCHA, Julio lo edito, lo mando de nuevo (se publico OTRA vez)
  // y borro el primero; el bot dijo "no estaba pasado" y "no se va a cobrar", pero seguia en PICHINCHA (se podia cobrar 2 veces).
  const hace = min => new Date(Date.parse(ABIERTO) - min * 60000).toISOString();
  const PJ = ID('PICHINCHA');
  const editar = id => ({ mensaje: { secretEncryptedMessage: { targetMessageKey: { id } } } });
  const LUIS = { id: 9054, mensaje_id: 'LUIS1', grupo_jid: GRUPO.grupo_jid, fecha_mensaje: hace(1), tipo: 'rct', autor_rol: 'cliente', estado: 'publicado', grupo_destino: 'PICHINCHA',
                 monto_usd: 500, banco: 'Pichincha', texto: 'PICHINCHA\nLUIS\nRetira con tarjeta\nMonto 500$',
                 datos: { registros: [{ tipo: 'rct', banco: 'Pichincha', monto_usd: 500, datos: { tarjeta: 'LUIS', telefono: null } }] } };
  const PUB = { pubs: [{ grupo_jid: PJ, mensaje_id: 'PUBLUIS1', destino: 'PICHINCHA', banco: 'Pichincha' }] };
  const SALDO_L = { saldo: { grupo_jid: GRUPO.grupo_jid, hoy: [{ id: 497, fecha: hace(1), tipo: 'pago', forma: 'rst', monto_usd: 500, detalle: 'RCT Pichincha', mensaje_id: 'LUIS1' }] } };
  const COBRADO = [{ id: 1, grupo_jid: PJ, mensaje_id: 'PUBLUIS1', cobro: 'cobrado' }];
  const textos = r => r.envios.map(e => e.texto || '').join('\n');
  const RX_NO_COBRAR = /^⚠️ NO COBRAR ⚠️\n[^\n]+ · Pichincha · LUIS · 500\$ \(\d\d:\d\d\)\n/;

  // a) EDITA el RCT ya publicado (REAL): "NO COBRAR" en PICHINCHA citando la publicacion, sale del saldo y la vigilancia pasa a verificar
  let r = correr('', Object.assign({ modo: 'real', recientes: [LUIS], pub: PUB, extra: editar('LUIS1') }, SALDO_L));
  const nc = r.envios.find(e => e.jid === PJ);
  chk(!!nc && nc.etapa === 'banco' && nc.citar === 'PUBLUIS1' && RX_NO_COBRAR.test(nc.texto) && /El cliente lo editó: se le pidió que lo mande de nuevo\. Cobren solo el que llegue corregido\.\nSi ya lo cobraron, avisen aquí\.$/.test(nc.texto),
      'EDITA un retiro ya publicado: "NO COBRAR" en PICHINCHA citando la publicacion vieja', '-> ' + JSON.stringify(nc && [nc.citar, nc.texto]));
  chk(JSON.stringify(r.envios[0].anulaciones) === JSON.stringify([{ grupo_jid: GRUPO.grupo_jid, mensaje_id: 'LUIS1' }]) && JSON.stringify(r.envios[0].noCobrar) === JSON.stringify([{ grupo_jid: PJ, mensaje_id: 'PUBLUIS1' }]),
      '...sale del saldo (el reenvio trae su pago) y la publicacion vieja pasa a verificar', '-> ' + JSON.stringify([r.envios[0].anulaciones, r.envios[0].noCobrar]));
  chk(r.envios.every(e => e.fila_id === 9054 && e.estado_fila === 'verificar' && e.grupo_destino === 'PICHINCHA'),
      '...la fila queda en verificar SIN perder donde estaba publicada', '-> ' + JSON.stringify(r.envios.map(e => [e.fila_id, e.estado_fila, e.grupo_destino])));
  chk(r.envios.some(e => e.jid === AVISOS && /Ya estaba PUBLICADO en PICHINCHA: ahí se avisó que NO cobren el viejo \(citándolo\) y sale del saldo \(pago 500\$\)\. Solo se cobra el que mande corregido\./.test(e.texto))
      && r.envios.some(e => e.etapa === 'cliente' && /envíe los datos de nuevo/.test(e.texto)), '...y en avisos lo dice; al cliente se le pide de nuevo como siempre', '-> ' + textos(r).slice(0, 300));
  // b) si ya lo habian cobrado: nada al banco, no sale del saldo, solo el aviso fuerte
  r = correr('', Object.assign({ modo: 'real', recientes: [LUIS], pub: PUB, vigPub: COBRADO, extra: editar('LUIS1') }, SALDO_L));
  chk(!r.envios.some(e => e.jid === PJ) && !r.envios.some(e => e.anulaciones || e.noCobrar) && /OJO: ya estaba publicado en PICHINCHA y YA LO COBRARON\. Si lo manda de nuevo, avisen en PICHINCHA que NO se cobra otra vez\./.test(textos(r)),
      '...si YA lo cobraron: nada al banco ni al saldo, solo el aviso', '-> ' + textos(r).slice(0, 200));
  // c) publicado ANTES de esto (sin la publicacion en Redis): el "NO COBRAR" va al grupo por su nombre, sin citar
  r = correr('', Object.assign({ modo: 'real', recientes: [LUIS], extra: editar('LUIS1') }, SALDO_L));
  const nc2 = r.envios.find(e => e.jid === PJ);
  chk(!!nc2 && !nc2.citar && RX_NO_COBRAR.test(nc2.texto) && !r.envios.some(e => e.noCobrar) && /sin poder citarlo: revisen cuál es/.test(textos(r)),
      '...sin la publicacion guardada: "NO COBRAR" igual (por el nombre del grupo, sin citar)', '-> ' + JSON.stringify(nc2 && nc2.citar));
  // d) grupo en ENSAYO: nada sale; la vista avisa y la fila conserva el grupo
  r = correr('', Object.assign({ recientes: [LUIS], pub: PUB, extra: editar('LUIS1') }, SALDO_L));
  chk(r.envios.length === 1 && r.envios[0].jid === AVISOS && /OJO: ya estaba publicado en PICHINCHA\. Si lo manda de nuevo, avisen ahí que el primero NO se cobra\./.test(r.envios[0].texto)
      && r.envios[0].estado_fila === 'verificar' && r.envios[0].grupo_destino === 'PICHINCHA' && !r.envios[0].anulaciones, 'ENSAYO: solo la vista con el aviso; la fila conserva el grupo', '-> ' + JSON.stringify([r.envios.length, r.envios[0].grupo_destino]));
  // e) un retiro sin publicar (no tiene grupo): la edicion sigue como antes
  r = correr('', { modo: 'real', recientes: [Object.assign({}, LUIS, { estado: 'confirmar_banco', grupo_destino: '' })], extra: editar('LUIS1') });
  chk(!r.envios.some(e => e.jid === PJ) && !/OJO|PUBLICADO/.test(textos(r)) && !r.envios.some(e => e.anulaciones), '...si no estaba publicado: como antes (sin NO COBRAR)');

  // f) despues BORRA el que edito (ya en verificar, con su grupo): no se le pregunta nada (ya se aviso NO COBRAR)
  r = correr('', { modo: 'real', extra: { borrado: true, id: 'LUIS1' }, filaBorrada: Object.assign({}, LUIS, { estado: 'verificar' }), rastro: [], pub: PUB });
  chk(r.envios.length === 0, 'BORRA el retiro que ya edito: nada (ya se aviso NO COBRAR y se le pidio de nuevo)', '-> ' + textos(r).slice(0, 120));
  // g) BORRA un retiro publicado (sin editar): se le pregunta; si dice SI se anula con el NO COBRAR
  r = correr('', Object.assign({ modo: 'real', extra: { borrado: true, id: 'LUIS1' }, filaBorrada: LUIS, rastro: [], pub: PUB }, SALDO_L));
  const preg = r.envios.find(e => e.jid === GRUPO.grupo_jid);
  const pend = preg && JSON.parse(preg.redisSet[0].valor);
  chk(!!preg && /¿Lo anulamos\?/.test(preg.texto) && pend.grupo_destino === 'PICHINCHA' && JSON.stringify(pend.pubs) === JSON.stringify(PUB.pubs)
      && /Si dice SÍ → está publicado en PICHINCHA y todavía no lo cobran: se ANULA, ahí se avisa "NO COBRAR" citando la publicación \(sale del saldo: pago 500\$\)/.test(textos(r)) && !r.envios.some(e => e.jid === PJ),
      'BORRA un retiro publicado: se le pregunta (y se guarda donde estaba publicado)', '-> ' + textos(r).slice(0, 260));
  // h) contesta SI: se anula, "NO COBRAR" en PICHINCHA citando la publicacion
  r = correr('si', Object.assign({ modo: 'real', borrPend: pend, rastro: [] }, SALDO_L));
  const nc3 = r.envios.find(e => e.jid === PJ);
  chk(!!nc3 && nc3.citar === 'PUBLUIS1' && RX_NO_COBRAR.test(nc3.texto) && /El cliente lo anuló\./.test(nc3.texto)
      && r.envios.some(e => e.jid === PJ && e.tipo === 'reaccion' && e.reaccionar_id === 'PUBLUIS1' && e.emoji === '❌')
      && r.envios.some(e => e.jid === GRUPO.grupo_jid && e.texto === 'Listo ✅ Ese retiro quedó anulado, no se va a cobrar.')
      && JSON.stringify(r.envios[0].anulaciones) === JSON.stringify([{ grupo_jid: GRUPO.grupo_jid, mensaje_id: 'LUIS1' }]) && JSON.stringify(r.envios[0].noCobrar) === JSON.stringify([{ grupo_jid: PJ, mensaje_id: 'PUBLUIS1' }])
      && r.envios.every(e => e.fila_id === 9054 && e.estado_fila === 'anulado')
      && /Estaba publicado en PICHINCHA sin cobrar: ahí se avisó "NO COBRAR" citándolo y quedó ANULADO \(sale del saldo: pago 500\$\)/.test(textos(r)),
      '...dice SI: se ANULA y en PICHINCHA "NO COBRAR" citando la publicacion', '-> ' + textos(r).slice(0, 300));
  // h2) contesta "no, ese no era para ustedes" (caso Angel Prueba): significa SI, anular + NO COBRAR + ❌
  r = correr('no, ese no era para ustedes', Object.assign({ modo: 'real', borrPend: pend, rastro: [] }, SALDO_L));
  const ncAngel = r.envios.find(e => e.jid === PJ);
  chk(!!ncAngel && ncAngel.citar === 'PUBLUIS1' && RX_NO_COBRAR.test(ncAngel.texto)
      && r.envios.some(e => e.jid === PJ && e.tipo === 'reaccion' && e.reaccionar_id === 'PUBLUIS1' && e.emoji === '❌')
      && r.envios.some(e => e.jid === GRUPO.grupo_jid && e.texto === 'Listo ✅ Ese retiro quedó anulado, no se va a cobrar.')
      && JSON.stringify(r.envios[0].anulaciones) === JSON.stringify([{ grupo_jid: GRUPO.grupo_jid, mensaje_id: 'LUIS1' }]),
      '...dice "no, ese no era para ustedes": se ANULA, "NO COBRAR" y ❌ en PICHINCHA', '-> ' + textos(r).slice(0, 300));
  // h3) contesta "no lo anules": se mantiene anotado como estaba (NO se anula)
  r = correr('no lo anules', Object.assign({ modo: 'real', borrPend: pend, rastro: [] }, SALDO_L));
  chk(!r.envios.some(e => e.jid === PJ) && r.envios.some(e => e.jid === GRUPO.grupo_jid && /dejamos anotado/.test(e.texto || '')),
      '...dice "no lo anules": NO se anula, se deja anotado', '-> ' + textos(r).slice(0, 200));
  // i) contesta SI pero ya lo cobraron: no se anula
  r = correr('si', Object.assign({ modo: 'real', borrPend: pend, rastro: [], vigPub: COBRADO }, SALDO_L));
  chk(!r.envios.some(e => e.jid === PJ || e.anulaciones) && /Ese retiro ya fue pasado al banco, por eso no se puede anular\./.test(textos(r)) && /ya está pasado en PICHINCHA \(ya lo COBRARON\): NO se anuló/.test(textos(r)),
      '...dice SI pero ya lo cobraron: NO se anula', '-> ' + textos(r).slice(0, 200));

  // j) "Armar Mapa": de cada publicacion tambien se guarda pubCli:<grupo del cliente>:<mensaje del cliente> (3 dias)
  const armar = (respuestas, accs) => new Function('$input', '$', code('Armar Mapa'))({ all: () => respuestas.map(json => ({ json })) },
    () => ({ itemMatching: i => ({ json: accs[i] }) })).map(i => i.json);
  const mapaDe = d => ({ etapa: 'banco', jid: ID(d), mapa: { cliente_jid: GRUPO.grupo_jid, id_msg_cliente: 'MSG7', fila_id: 7, banco: 'x', destino: d } });
  const out = armar([{ key: { id: 'P1' } }, { key: { id: 'P2' } }, { key: { id: 'S1' } }], [mapaDe('PICHINCHA'), mapaDe('GUAYAQUIL'), { etapa: 'cliente', jid: GRUPO.grupo_jid, tipo: 'sticker' }]);
  const pc = out.filter(x => /^pubCli:/.test(x.clave));
  chk(pc.length === 1 && pc[0].clave === 'pubCli:' + GRUPO.grupo_jid + ':MSG7' && pc[0].ttl === 3 * 24 * 3600
      && JSON.stringify(JSON.parse(pc[0].valor).pubs.map(p => [p.grupo_jid, p.mensaje_id, p.destino])) === JSON.stringify([[ID('PICHINCHA'), 'P1', 'PICHINCHA'], [ID('GUAYAQUIL'), 'P2', 'GUAYAQUIL']])
      && out.filter(x => /^mayorPub:/.test(x.clave)).length === 2, '"Armar Mapa" guarda tambien DONDE quedo publicado cada mensaje del cliente (pubCli)', '-> ' + JSON.stringify(pc));
  chk(!armar([{ error: { message: 'x' } }], [mapaDe('PICHINCHA')]).some(x => /^pubCli:/.test(x.clave)), '...si el envio fallo, no');
  // k) "Armar No Cobrar": una por publicacion
  const anc = new Function('$input', code('Armar No Cobrar'))({ all: () => [{ json: { noCobrar: [{ grupo_jid: PJ, mensaje_id: 'A' }, { grupo_jid: PJ, mensaje_id: 'A' }, { grupo_jid: PJ, mensaje_id: '' }] } }, { json: {} }] }).map(i => i.json);
  chk(JSON.stringify(anc) === JSON.stringify([{ grupo_jid: PJ, mensaje_id: 'A' }]), '"Armar No Cobrar": una por publicacion (sin repetir ni vacias)', '-> ' + JSON.stringify(anc));

  // l) un RST ANULADO no hace "repetido" al que lo vuelve a mandar
  const PICH = ['Banco: Pichincha', 'Código: 4321', 'Teléfono: 0990000009', 'Monto: 150'].join(SALTO);
  const viejo = estado => ({ id: 931, mensaje_id: 'MSGRST9', tipo: 'rst', banco: 'Pichincha', estado, fecha_mensaje: hace(1),
                             datos: { n_registros: 1, registros: [{ tipo: 'rst', banco: 'Pichincha', monto_usd: 150, datos: { codigos: ['4321'], telefono: '0990000009' } }] } });
  chk(!correr(PICH, { modo: 'real', recientes: [viejo('publicado')] }).envios.some(e => DEST_DE(e.jid)), '(el mismo RST ya publicado SI es repetido: no se publica)');
  chk(correr(PICH, { modo: 'real', recientes: [viejo('anulado')] }).envios.some(e => DEST_DE(e.jid)), 'un RST que se ANULO no hace "repetido": el que lo manda de nuevo se publica');
}

console.log('=== RST CORREGIDO (Kelvin, 16/12, Mario E): mismo código con OTRO monto = corrección, no repetido ===');
{
  const hace = min => new Date(Date.parse(ABIERTO) - min * 60000).toISOString();
  const RST = monto => ['*pichincha*', 'Luis', 'monto ' + monto + '$', 'C1: 9789', '099 000 0222'].join(SALTO);
  const viejo = (estado, extra) => Object.assign({ id: 931, mensaje_id: 'MSG300', grupo_jid: GRUPO.grupo_jid, tipo: 'rst', banco: 'Pichincha', estado, grupo_destino: 'PICHINCHA', monto_usd: 300,
    fecha_mensaje: hace(2), autor_rol: 'cliente', datos: { n_registros: 1, registros: [{ tipo: 'rst', banco: 'Pichincha', monto_usd: 300, datos: { codigos: ['9789'], telefono: '0990000222' } }] } }, extra || {});
  const SALDO_300 = { saldo: { grupo_jid: GRUPO.grupo_jid, saldo_corrido: 300, hoy: [{ tipo: 'pago', forma: 'rst', monto_usd: 300, detalle: 'RST Pichincha', fecha: hace(2), mensaje_id: 'MSG300' }] } };
  let r = correr(RST(500), Object.assign({ modo: 'real', recientes: [viejo('publicado')] }, SALDO_300));
  const aPich = r.envios.filter(e => DEST_DE(e.jid) === 'PICHINCHA');
  chk(aPich.some(e => /Monto: 500\$/.test(e.texto || '')), 'el de 500$ con el mismo código que el de 300$: SÍ se publica en PICHINCHA', '-> ' + JSON.stringify(r.envios.map(e => [e.etapa, String(e.texto || '').slice(0, 60)])));
  const nc = aPich.find(e => /NO COBRAR/.test(e.texto || ''));
  chk(!!nc && /300\$/.test(nc.texto) && /corregido/.test(nc.texto) && nc.fila_id === 931 && nc.estado_fila === 'anulado',
      '...y en PICHINCHA se avisa "NO COBRAR" el de 300$; su fila queda "anulado"', '-> ' + JSON.stringify(nc && [nc.texto, nc.fila_id, nc.estado_fila]));
  const anul = r.envios.flatMap(e => e.anulaciones || []);
  chk(anul.some(a => a.mensaje_id === 'MSG300'), '...el pago viejo de 300$ sale del saldo (se anula)', '-> ' + JSON.stringify(anul));
  chk(r.envios.some(e => (e.movimientos || []).some(m => m.tipo === 'pago' && m.monto_usd === 500)), '...y el de 500$ entra como pago');
  chk(r.envios.some(e => e.jid === AVISOS && /CORREGIDO/.test(e.texto || '') && /300\$ → 500\$/.test(e.texto || '')), '...en avisos: "mandó CORREGIDO ... 300$ → 500$"');
  chk(!r.envios.some(e => /MISMO código que uno de/.test(e.texto || '')), '...ya NO sale el aviso de "repetido"');
  // el mismo monto sigue siendo repetido
  r = correr(RST(300), { modo: 'real', recientes: [viejo('publicado')] });
  chk(!r.envios.some(e => DEST_DE(e.jid)) && r.envios.some(e => /MISMO código/.test(e.texto || '')), 'el mismo código con el MISMO monto sigue siendo repetido (no se publica)');
  // lo habia BORRADO y el bot le pregunto "¿Lo anulamos?": la correccion es la respuesta
  r = correr(RST(500), Object.assign({ modo: 'real', recientes: [viejo('publicado')], borrPend: { estado: 'pregunta', mensaje_id: 'MSG300' } }, SALDO_300));
  const cli = r.envios.find(e => e.jid === GRUPO.grupo_jid && /Anulamos el de 300\$ y pasamos el corregido de 500\$/.test(e.texto || ''));
  chk(!!cli && (cli.redisSet || []).some(x => x.clave === 'borrPend:' + GRUPO.grupo_jid && /usado/.test(x.valor)),
      'si lo había borrado (pregunta pendiente): al cliente "Anulamos el de 300$ y pasamos el corregido de 500$" y la pregunta se da por contestada', '-> ' + JSON.stringify(r.envios.filter(e => e.jid === GRUPO.grupo_jid).map(e => [e.texto, e.redisSet])));
  // si el viejo ya estaba anulado, borrarlo despues no pregunta nada
  r = correr('', { modo: 'real', extra: { borrado: true, id: 'MSG300' }, filaBorrada: viejo('anulado'), rastro: [] });
  chk(!r.envios.some(e => /lo anulamos/i.test(e.texto || '')), 'borrar despues el viejo que ya quedó anulado: no se le pregunta "¿Lo anulamos?"', '-> ' + JSON.stringify(r.envios.map(e => String(e.texto || '').slice(0, 60))));
}

console.log('=== CORTE Y CIERRE DE COBROS SIN RESTAR LAS ENTREGAS (Kelvin, 21/12: "da un cierre muy raro") ===');
{
  // El dia 21/12 completo (forma real; montos, ids, telefonos y nombres inventados)
  const COB = { grupo_jid: '120363000000000990@g.us', nombre: '🪪COBROS💳', tipo: 'destino', activo: true, publicar: true };
  const JC = '593990000077', D = COB.grupo_jid;
  const DEST = DESTINOS.concat([COB]);
  const v = (id, resumen, hhmm, extra) => Object.assign({ id, mensaje_id: 'F' + id, grupo_jid: D, resumen, cobro: 'cobrado', cobro_en: '2026-12-21T' + hhmm + ':00Z', cobrado_por: JC, cobrado_por_nombre: 'Cobrador Uno' }, extra || {});
  const FILAS = [v(1, 'COBROS 5127.40$ (Apertura del día)', '16:03'), v(2, 'COBROS -20$ (vale)', '16:04'), v(3, 'COBROS 500$ (a)', '16:56'), v(4, 'COBROS 500$ (b)', '21:06'), v(5, 'COBROS 500$ (c)', '21:07'),
    v(6, 'COBROS ENTREGA -5200$ (Entregado -5.200$)', '22:43'), v(7, 'COBROS ENTREGA -4480$ (Entregado -4.480$)', '22:43')];
  const NOCHE = [v(8, 'COBROS 1000$ (d)', '23:29'), v(9, 'COBROS 211.25$ (e)', '23:30'), v(10, 'COBROS 100$ (f)', '23:31')];
  const ULT = '2026-12-21T22:10:05+00:00';
  const vista = (n, total, gas) => ({ cobrador: D, n_rst: n, total_usd: total, ultimo_corte: ULT, detalle: { n_gastos: gas, cobradores: [{ cobrador: JC, nombre: 'Cobrador Uno', n_rst: n, n_gastos: gas, total_usd: total }] } });
  const O = extra => Object.assign({ modo: 'real', grupo: COB, destinos: DEST, extra: { numero: JC, nombre: 'Cobrador Uno' } }, extra);
  const banco = p => (p.envios.find(e => e.etapa === 'banco') || {}).texto || '';
  const bot = p => JSON.parse((p.envios.flatMap(e => e.redisSet || []).filter(r => r.clave === 'sinBanco:' + D).pop() || { valor: '{}' }).valor).cortesBot || [];
  const cuadra = p => !p.envios.some(e => /NO CUADRA/.test(e.texto || ''));

  // 1) el corte de las 7:30 pm: la vista daba -8368.75$
  let p = correr('Corte', O({ corte: vista(5, -8368.75, 2), filasCobros: FILAS.concat(NOCHE) })), t = banco(p);
  chk(/Total corte: 1311\.25\$ \(3 RST\)/.test(t) && !/Entregas|8368|Solo gastos|9680/.test(t), 'corte de COBROS: solo lo cobrado, 1311.25$ (las entregas no entran)', '-> ' + JSON.stringify(t));
  chk(p.envios.flatMap(e => e.cortes || []).some(c => c.total_usd === 1311.25 && c.n_rst === 3), '...el corte se cierra con 1311.25$', '-> ' + JSON.stringify(p.envios.map(e => e.cortes)));
  chk((bot(p)[0] || {}).total === 1311.25, '...y esa es la suma que se compara con la del cobrador', '-> ' + JSON.stringify(bot(p)));

  // 2) solo entregas (7:28 pm): no hay cobros, no se cierra y no entra en el resumen de los bancos (21/12)
  p = correr('Corte', O({ corte: vista(2, -9680, 2), filasCobros: FILAS })); t = banco(p);
  chk(/= 0\$: no hay cobros en este corte/.test(t) && !/Entregas/.test(t) && !p.envios.some(e => e.cortes) && !p.envios.some(e => e.consolidadoCobros), 'corte con solo entregas: 0$, sin cerrar el corte ni entrar en el resumen', '-> ' + JSON.stringify(t));

  // 3) con gastos: se ve cobrado, gastos y total
  p = correr('Corte', O({ corte: Object.assign(vista(2, 5107.40, 1), { ultimo_corte: null }), filasCobros: FILAS.slice(0, 2) })); t = banco(p);
  chk(/💰 Cobrado: 5127\.40\$ \(1 RST\)/.test(t) && /🧾 Gastos y vales: -20\$ \(1\)/.test(t) && /Total corte: 5107\.40\$ \(1 RST \+ 1 gasto\)/.test(t) && !/Entregas/.test(t), 'corte con un vale: cobrado, gastos y total por separado', '-> ' + JSON.stringify(t));

  // 4) el cierre: 7918.65$ (antes -1761.35$) y el cobrador escribio 7,918.7$
  const CIERRE = { ultimo_corte: ULT, n_rst: 10, total_usd: -1761.35, detalle: { cortes: [{ n: 1, hora: '11:04', cobrador: 'Cobrador Uno', total: 5107.40, n_rst: 2 }, { n: 2, hora: '17:10', cobrador: 'Cobrador Uno', total: 1500, n_rst: 3 }],
    suma_cortes: 6607.40, sin_cortar_usd: -8368.75, sin_cortar_rst: 5, rst_dia_usd: -1761.35, rst_dia_n: 10, pendientes_n: 0, pendientes_usd: 0 } };
  p = correr('Cierre del día', O({ corte: CIERRE, filasCobros: FILAS.concat(NOCHE) })); t = banco(p);
  chk(/\*Total COBROS hoy \(cobrado menos gastos\):\* \*7918\.65\$\*/.test(t) && /Cobrado: 7938\.65\$ \(7 RST\)/.test(t) && /Sin cortar aún:\* 1311\.25\$/.test(t) && /CUADRA EXACTO/.test(t) && /📦 Entregas[^\n]*9680\$ \(2\)/.test(t) && !/-1761/.test(t),
      'cierre de COBROS: 7918.65$ y las entregas aparte (antes -1761.35$)', '-> ' + JSON.stringify(t));
  const eC = bot(p)[0] || {};
  chk(eC.tipo === 'cierre' && eC.total === 7918.65, '...y la suma del bot es 7918.65$', '-> ' + JSON.stringify(eC));
  const hora = new Date((1795000000 + n) * 1000).toISOString();
  const marca = { id: 5, mensaje_id: eC.mensaje_id, fecha_mensaje: hora, autor_rol: 'otro', autor_numero: JC, tipo: 'otro', texto: 'Cierre del día', datos: {} };
  const suma = txt => correr(txt, O({ hora: new Date((1795000000 + n + 1) * 1000).toISOString(), recientes: [marca], sinBanco: { cortesBot: [Object.assign({}, eC, { t: Date.parse(hora) })] } }));
  p = suma('7,918.7$ ✅');
  chk(p.pasa && cuadra(p), '...el cobrador escribe "7,918.7$ ✅": cuadra, no hay aviso', '-> ' + JSON.stringify(p.envios.map(e => e.texto)));
  p = suma('8,000$ ✅');
  chk(!cuadra(p), '...y si escribe otra cosa ("8,000$"), si avisa');

  // 5) si no se pudieron leer las filas, o si es un banco: queda como antes
  p = correr('Corte', O({ corte: vista(3, 920, 1), filasCobros: [{ error: 'no se pudo' }] }));
  chk(/Total corte: 920\$ \(2 RST \+ 1 gasto\)/.test(banco(p)), 'sin las filas (Supabase no contesto): usa la vista, como antes', '-> ' + JSON.stringify(banco(p)));
  p = correr('Corte', Object.assign(O({ corte: vista(3, 920, 1), filasCobros: FILAS }), { grupo: Object.assign({}, BANCO_GRUPO, { publicar: true }) }));
  chk(/Total corte: 920\$/.test(banco(p)) && !/Entregas/.test(banco(p)), 'en un BANCO no cambia nada', '-> ' + JSON.stringify(banco(p)));
}

console.log('=== SALDO DISPONIBLE AL PASAR LA ENTREGA EN COBROS (Kelvin, 21/12) ===');
{
  // El dia 21/12 (montos, ids, telefonos y nombres inventados). Horas en UTC: Ecuador = -5.
  const g = i => '12036300000000098' + i + '@g.us';
  const COB = g(0), PIC = g(1), GUA = g(2), PRO = g(3), PAC = g(4), BOL = g(5);
  const NOMBRES = [[COB, '🪪COBROS💳'], [PIC, 'PICHINCHA'], [GUA, 'GUAYAQUIL'], [PRO, 'PRODUBANCO'], [PAC, 'PACIFICO'], [BOL, 'BOLIVARES EFECTIVO']].map(([grupo_jid, nombre]) => ({ grupo_jid, nombre, tipo: 'destino' }));
  const c = (grupo_jid, total_usd, hasta) => ({ id: 1, grupo_jid, total_usd, hasta });
  const v = (mensaje_id, grupo_jid, resumen, cuando) => ({ id: 1, mensaje_id, grupo_jid, resumen, cobro: 'cobrado', cobro_en: cuando, recibido_en: cuando });
  const MANANA = [c(COB, 5107.40, '2026-12-21T16:04:20Z')];
  const TARDE = [c(PIC, 1310, '2026-12-21T22:09:08Z'), c(GUA, 970, '2026-12-21T22:09:28Z'), c(PRO, 500, '2026-12-21T22:09:42Z'), c(COB, 1500, '2026-12-21T22:10:05Z'), c(PAC, 300, '2026-12-21T22:10:23Z')];
  const NOCHE = [c(BOL, 640, '2026-12-22T00:26:23Z'), c(GUA, 1390, '2026-12-22T00:27:04Z'), c(PIC, 3250, '2026-12-22T00:28:17Z'), c(COB, 1311.25, '2026-12-22T00:36:00Z')];
  const E1 = v('E1', COB, 'COBROS ENTREGA -5200$ (Entregado -5.200$)', '2026-12-21T22:43:00Z'), E2 = v('E2', COB, 'COBROS ENTREGA -4480$ (Entregado -4.480$)', '2026-12-21T22:43:30Z');
  const E3 = v('E3', COB, 'COBROS ENTREGA -7000$ (-7000$ Entregado)', '2026-12-22T01:33:59Z');
  const TARDIO = v('P9', PIC, 'PICHINCHA 500$ (RST)', '2026-12-22T01:50:00Z');
  const cierre = (grupo_jid, fecha_mensaje, texto) => ({ id: 1, grupo_jid, fecha_mensaje, texto: texto || 'Cierre del día' });
  const correrNodo = (nombre, entrada, mapa, ahora) => {
    class Reloj extends Date { constructor(...a){ super(...(a.length ? a : [ahora])); } static now(){ return Date.parse(ahora); } }
    const de = n => (Array.isArray(mapa[n]) ? mapa[n] : [mapa[n] || {}]).map(json => ({ json }));
    return new Function('$input', '$', 'Date', code(nombre))({ first: () => ({ json: entrada }), all: () => [{ json: entrada }] }, n => ({ first: () => de(n)[0], all: () => de(n) }), Reloj).map(i => i.json);
  };
  const G_COB = { grupo_jid: COB, nombre: '🪪COBROS💳', tipo: 'destino', publicar: true };
  // recorre los dos codigos: la fila anotada -> el mensaje del saldo
  const saldo = (ent, cortes, cobrados, cierres, o) => {
    o = o || {};
    const e = correrNodo('Entrega Anotada', ent, { 'Cuando lo Llama el Bot': { grupo: o.grupo || G_COB } }, o.ahora || ent.cobro_en);
    if (!e.length) return null;
    return correrNodo('Armar Saldo Disponible', {}, { 'Entrega Anotada': e[0], 'Contar Saldo': { [e[0].clave]: o.veces || 1 }, 'Cortes de Hoy': cortes, 'Cobrado de Hoy': cobrados, 'Cierres de Hoy': cierres || [{}], 'Nombres de Grupos': NOMBRES }, o.ahora || ent.cobro_en)[0] || null;
  };
  let r = saldo(E1, MANANA.concat(TARDE), [E1]);
  chk(r && r.jid === COB && r.citar === 'E1' && /^💰 \*Saldo disponible: 4487\.40\$\*/.test(r.texto) && /Cortes de hoy: 9687\.40\$/.test(r.texto) && /• Cobros: 6607\.40\$/.test(r.texto) && /Entregas de hoy: -5200\$ \(1\)$/.test(r.texto),
      '1ra entrega (5200$): cortes de todos los grupos 9687.40$ -> quedan 4487.40$, citando la entrega', '-> ' + JSON.stringify(r));
  r = saldo(E2, MANANA.concat(TARDE), [E1, E2]);
  chk(r && /^💰 \*Saldo disponible: 7\.40\$\*/.test(r.texto) && /-9680\$ \(2\)/.test(r.texto), '2da entrega (4480$): quedan 7.40$', '-> ' + JSON.stringify(r && r.texto));
  const TODOS = MANANA.concat(TARDE, NOCHE);
  r = saldo(E3, TODOS, [E1, E2, E3]);
  chk(r && /^⚠️ \*Saldo disponible: -401\.35\$\* \(se entregó 401\.35\$ de más que los cortes\)/.test(r.texto), 'a las 8:34 pm (sin el RST de 500$, que se marco despues): dice que se entrego de mas', '-> ' + JSON.stringify(r && r.texto));
  const CIERRE = [cierre(PIC, '2026-12-22T02:03:00Z'), cierre(COB, '2026-12-22T02:04:00Z')];
  r = saldo(E3, TODOS, [E1, E2, E3, TARDIO], CIERRE, { ahora: '2026-12-22T02:10:00Z' });
  chk(r && /^💰 \*Saldo disponible: 98\.65\$\*/.test(r.texto) && /Cortes de hoy: 16778\.65\$/.test(r.texto) && /• Pichincha: 5060\$/.test(r.texto) && /-16680\$ \(3\)/.test(r.texto), 'con el cierre de las 9:04 pm: 16778.65$ - 16680$ = 98.65$', '-> ' + JSON.stringify(r && r.texto));
  r = saldo(E3, TODOS, [E1, E2, E3, TARDIO], [cierre(PIC, '2026-12-22T02:03:00Z', 'Corte')], { ahora: '2026-12-22T02:10:00Z' });
  chk(r && /-401\.35\$/.test(r.texto), 'lo cobrado despues del ultimo corte no cuenta hasta el proximo corte o el cierre');
  const todo = v('E9', COB, 'COBROS ENTREGA -2610$ (Entregado)', '2026-12-21T23:00:00Z'), CORT = [c(PIC, 1310, '2026-12-21T22:09:08Z'), c(COB, 1300.3, '2026-12-21T22:10:05Z')];
  r = saldo(todo, CORT, [todo]);
  chk(r && /^💰 \*Saldo disponible: 0\$\* ✅ todo entregado/.test(r.texto), 'entrega que deja 0$ (30 centavos de diferencia): "todo entregado"', '-> ' + JSON.stringify(r && r.texto));
  r = saldo(todo, CORT, [todo, v('G1', COB, 'COBROS -20$ (parqueo)', '2026-12-21T22:30:00Z'), v('G0', COB, 'COBROS -9$ (ligas)', '2026-12-21T22:00:00Z')]);
  chk(r && /-19\.70\$/.test(r.texto) && /Gastos sin cortar: -20\$/.test(r.texto), 'un gasto despues del corte se resta; el que ya entro en el corte no se resta otra vez', '-> ' + JSON.stringify(r && r.texto));
  // lo que NO contesta
  chk(!saldo(E1, TARDE, [E1], null, { veces: 2 }), 'un segundo ✅ en la misma entrega: no contesta otra vez');
  chk(!saldo(Object.assign({}, E1, { cobro: 'no_cobrado' }), TARDE, [E1]) && !saldo(v('X', COB, 'COBROS 500$ (Juan)', E1.cobro_en), TARDE, [E1]) && !saldo(v('X', COB, 'COBROS -20$ (vale)', E1.cobro_en), TARDE, [E1]), 'con ❌, un cobro o un gasto: no contesta');
  chk(!saldo(E1, TARDE, [E1], null, { ahora: '2026-12-22T15:00:00Z' }), 'el ✅ a una entrega de AYER: no contesta');
  chk(!saldo(E1, TARDE, [E1], null, { grupo: Object.assign({}, G_COB, { publicar: false }) }), 'grupo en ensayo: no contesta');
  r = saldo(E1, [{ error: 'caido' }], [E1]);
  chk(r && r.jid !== COB && !r.citar && /no pude sacar el saldo/.test(r.texto), 'si Supabase no contesta: avisa en el grupo de avisos, no inventa un saldo en COBROS', '-> ' + JSON.stringify(r));
  // la respuesta del bot no se lee como otra entrega
  const txt = saldo(E1, MANANA.concat(TARDE), [E1]).texto, propio = correr(txt, { modo: 'real', grupo: G_COB, destinos: DESTINOS.concat([G_COB]), extra: { jid: COB } });
  const vig = new Function('$input', '$', code('Vigilar Vencimiento'))({ first: () => ({ json: {} }) }, n2 => ({ first: () => ({ json: n2 === 'Decidir' ? { grupo_jid: COB, mensaje_id: 'BOT1', texto: txt, fecha_mensaje: new Date().toISOString(), datos: { registros: [] } } : n2 === 'Guardar en Supabase' ? { id: 1 } : { grupo: G_COB } }) }));
  chk(!vig.length && !propio.envios.length, 'el mensaje "Saldo disponible" del bot no se anota como entrega ni como cobro', '-> ' + JSON.stringify([vig, propio.envios]));
}

console.log('=== CONSOLIDADO DE CORTES A COBROS (Kelvin, 16/12): 5 min de espera (17/12) + menos gastos ===');
{
  // (17/12) la espera es de 5 minutos: los cortes de a uno por minuto salen en UN solo mensaje
  const esp = wf.nodes.find(x => x.name === 'Esperar 5 Minutos Cobros');
  chk(!!esp && esp.parameters.amount === 5 && esp.parameters.unit === 'minutes', 'la espera antes del resumen a COBROS es de 5 minutos', JSON.stringify(esp && esp.parameters));
  chk(((wf.connections['Guardar Tanda Cobros'] || {}).main || [[]])[0].some(x => x.node === 'Esperar 5 Minutos Cobros')
      && ((wf.connections['Esperar 5 Minutos Cobros'] || {}).main || [[]])[0].some(x => x.node === 'Verificar Tanda Cobros'), '   ...entre Guardar Tanda y Verificar Tanda');
  const COBROS_JID = '120363000000000199@g.us';
  const runC = (nombre, inp, mapa) => new Function('$input', '$', code(nombre))(
    { all: () => (Array.isArray(inp) ? inp : [inp]).map(json => ({ json })), first: () => ({ json: Array.isArray(inp) ? inp[0] : inp }) },
    n => ({ first: () => ({ json: Array.isArray(mapa[n]) ? mapa[n][0] : mapa[n] }), all: () => (Array.isArray(mapa[n]) ? mapa[n] : [mapa[n]]).map(json => ({ json })) })
  ).map(i => i.json);

  // 1) Acumular 4 bancos seguidos (ejemplo exacto de Kelvin: 450 + 320 + 180 + 150)
  const cortesEj = [
    { cobros_jid: COBROS_JID, grupo_jid: ID('PICHINCHA'), banco: 'Pichincha', es_cobros: false, tipo: 'corte', dia: '2026-12-16', monto: 450, n: 3, hora: '14:29', ts: Date.now(), token: 't1' },
    { cobros_jid: COBROS_JID, grupo_jid: ID('GUAYAQUIL'), banco: 'Guayaquil', es_cobros: false, tipo: 'corte', dia: '2026-12-16', monto: 320, n: 2, hora: '14:29', ts: Date.now(), token: 't2' },
    { cobros_jid: COBROS_JID, grupo_jid: ID('PRODUBANCO'), banco: 'Produbanco', es_cobros: false, tipo: 'corte', dia: '2026-12-16', monto: 180, n: 1, hora: '14:30', ts: Date.now(), token: 't3' },
    { cobros_jid: COBROS_JID, grupo_jid: ID('PACIFICO'), banco: 'Pacífico', es_cobros: false, tipo: 'corte', dia: '2026-12-16', monto: 150, n: 1, hora: '14:30', ts: Date.now(), token: 't4' },
  ];
  let tandaJson = '';
  let ultimoGuardar = null;
  for (const c of cortesEj) {
    const ext = runC('Armar Consolidado', [{ consolidadoCobros: c }], {});
    const g = runC('Agregar a Tanda Cobros', [{ tanda: tandaJson }], { 'Armar Consolidado': ext[0] });
    tandaJson = g[0].valor;
    ultimoGuardar = g[0];
  }
  // 2) Ejecucion anterior (t1) despues del minuto: su token ya no es el ultimo (t4) -> NO envia nada
  const viejoRes = runC('Armar Resumen Cobros', [{}], {
    'Agregar a Tanda Cobros': { token: 't1', cobros_jid: COBROS_JID },
    'Verificar Tanda Cobros': { tanda: tandaJson },
    'Leer Gastos Cobros': [{ mensaje_id: 'G1', resumen: 'COBROS -85$ (gastos)' }],
    'Leer Ultimo Consolidado': { ultimo: '' }
  });
  chk(viejoRes.length === 0, 'si otro banco corto durante el minuto (token viejo): no envia duplicado', '-> ' + JSON.stringify(viejoRes));

  // 3) Ultima ejecucion (t4) despues del minuto: envia formato exacto con menos gastos -$85.00 y Total $1,015.00
  const esperado = ['Corte hasta las 14:30', 'Pichincha: $450.00', 'Guayaquil: $320.00', 'Produbanco: $180.00', 'Pacífico: $150.00', 'Menos gastos: -$85.00', 'Total: $1,015.00'].join(SALTO);
  const finalRes = runC('Armar Resumen Cobros', [{}], {
    'Agregar a Tanda Cobros': ultimoGuardar,
    'Verificar Tanda Cobros': { tanda: tandaJson },
    'Leer Gastos Cobros': [{ mensaje_id: 'G1', resumen: 'COBROS -85$ (gastos)' }],
    'Leer Ultimo Consolidado': { ultimo: '' }
  });
  chk(finalRes.length === 1 && finalRes[0].jid === COBROS_JID && finalRes[0].texto === esperado,
      'consolidado a COBROS arma el texto exacto (bancos + menos gastos + total)', '-> ' + JSON.stringify(finalRes[0] && finalRes[0].texto));

  // 4) Segundo corte del mismo dia: el gasto G1 ya fue descontado, no se vuelve a restar
  const tanda2 = JSON.stringify({ dia: '2026-12-16', tipo: 'corte', cobros_jid: COBROS_JID, hora: '18:00', ts: Date.now(), token: 't5', bancos: [{ banco: 'Pichincha', grupo_jid: ID('PICHINCHA'), monto: 200, es_cobros: false, hora: '18:00', ts: Date.now() }] });
  const res2 = runC('Armar Resumen Cobros', [{}], {
    'Agregar a Tanda Cobros': { token: 't5', cobros_jid: COBROS_JID },
    'Verificar Tanda Cobros': { tanda: tanda2 },
    'Leer Gastos Cobros': [{ mensaje_id: 'G1', resumen: 'COBROS -85$ (gastos)' }, { mensaje_id: 'G2', resumen: 'COBROS -15$ (parqueo)' }],
    'Leer Ultimo Consolidado': { ultimo: finalRes[0].ultimo_valor }
  });
  chk(res2.length === 1 && res2[0].texto === ['Corte hasta las 18:00', 'Pichincha: $200.00', 'Menos gastos: -$15.00', 'Total: $185.00'].join(SALTO),
      'en el 2do corte del dia solo resta gastos nuevos (no repite G1)', '-> ' + JSON.stringify(res2[0] && res2[0].texto));

  // 5) Entrega a proveedor / JK en COBROS ("Entrega a marcelo 11770"): va en "Menos entregas" (NO en "Menos gastos") y se registra en entregas_cobradores
  const GRP_COBROS = { grupo_jid: COBROS_JID, nombre: '🪪COBROS💳', tipo: 'destino', activo: true, publicar: true };
  const vigEnt = new Function('$input', '$', code('Vigilar Vencimiento'))(
    { first: () => ({ json: {} }) },
    n => ({ first: () => ({ json: n === 'Decidir' ? { grupo_jid: COBROS_JID, mensaje_id: 'ENT1', texto: 'Entrega a marcelo 11770 ✅', fecha_mensaje: new Date().toISOString(), datos: { registros: [], autor_nombre: 'Kelvin' } } : n === 'Guardar en Supabase' ? { id: 1 } : { grupo: GRP_COBROS } }) })
  ).map(i => i.json);
  chk(vigEnt.length === 1 && vigEnt[0].resumen.startsWith('COBROS ENTREGA -11770$') && vigEnt[0].cobro === 'cobrado',
      '"Entrega a marcelo 11770 ✅" en COBROS se anota como COBROS ENTREGA -11770$ (resta en Cobros)', '-> ' + JSON.stringify(vigEnt));

  const resEnt = runC('Armar Resumen Cobros', [{}], {
    'Agregar a Tanda Cobros': { token: 't6', cobros_jid: COBROS_JID },
    'Verificar Tanda Cobros': { tanda: JSON.stringify({ dia: '2026-12-16', tipo: 'cierre', cobros_jid: COBROS_JID, hora: '18:51', ts: Date.now(), token: 't6', bancos: [{ banco: 'Pichincha', grupo_jid: ID('PICHINCHA'), monto: 12000, es_cobros: false, hora: '18:50', ts: Date.now() }, { banco: 'Cobros', grupo_jid: COBROS_JID, monto: 0, es_cobros: true, hora: '18:51', ts: Date.now() }] }) },
    'Leer Gastos Cobros': [
      { mensaje_id: 'G1', resumen: 'COBROS -110$ (gastos)' },
      { mensaje_id: 'ENT1', resumen: 'COBROS ENTREGA -11770$ (Entrega a marcelo 11770)' }
    ],
    'Leer Ultimo Consolidado': { ultimo: '' }
  });
  chk(resEnt.length === 1 && resEnt[0].texto === ['Cierre del día hasta las 18:51', 'Pichincha: $12,000.00', 'Menos gastos: -$110.00', 'Menos entregas: -$11,770.00', 'Total: $120.00'].join(SALTO),
      'en el consolidado las entregas salen en "Menos entregas" (separadas de gastos) y restan del Total', '-> ' + JSON.stringify(resEnt[0] && resEnt[0].texto));

  // (Kelvin, 21/12) El resumen de un CORTE no resta las entregas; el del CIERRE si. Montos e ids inventados.
  const fila = (mensaje_id, resumen) => ({ mensaje_id, resumen });
  const F_MANANA = [fila('A1', 'COBROS 5127.40$ (apertura)'), fila('A2', 'COBROS -20$ (vale)')], F_TARDE = [1, 2, 3].map(i => fila('B' + i, 'COBROS 500$ (x)'));
  const F_NOCHE = [fila('C1', 'COBROS 1000$ (x)'), fila('C2', 'COBROS 211.25$ (x)'), fila('C3', 'COBROS 100$ (x)')];
  const ENT1 = fila('D1', 'COBROS ENTREGA -5200$ (x)'), ENT2 = fila('D2', 'COBROS ENTREGA -4480$ (x)'), ENT3 = fila('D3', 'COBROS ENTREGA -7000$ (x)');
  const resumen = (tipo, hora, bancos, filas, ultimo) => runC('Armar Resumen Cobros', [{}], {
    'Agregar a Tanda Cobros': { token: 't7', cobros_jid: COBROS_JID },
    'Verificar Tanda Cobros': { tanda: JSON.stringify({ dia: '2026-12-21', tipo, cobros_jid: COBROS_JID, hora, ts: Date.now(), token: 't7', bancos: bancos.map(([banco, monto]) => ({ banco, monto, es_cobros: banco === 'Cobros' })) }) },
    'Leer Gastos Cobros': filas, 'Leer Ultimo Consolidado': { ultimo: ultimo || '' } })[0];
  const TARDE = [['Pichincha', 1310], ['Guayaquil', 970], ['Produbanco', 500], ['Cobros', 1500], ['Pacífico', 300]];
  const T_TARDE = ['Corte hasta las 17:10', 'Pichincha: $1,310.00', 'Guayaquil: $970.00', 'Produbanco: $500.00', 'Pacífico: $300.00', 'Cobros: $1,500.00', 'Total: $4,580.00'].join(SALTO);
  const m1 = resumen('corte', '11:04', [['Cobros', 5107.40]], F_MANANA);
  chk(m1.texto === ['Corte hasta las 11:04', 'Cobros: $5,127.40', 'Menos gastos: -$20.00', 'Total: $5,107.40'].join(SALTO), '21/12, 11:04 am: el gasto si se resta', '-> ' + JSON.stringify(m1.texto));
  const m2 = resumen('corte', '17:10', TARDE, F_MANANA.concat([ENT1], F_TARDE), m1.ultimo_valor);
  chk(m2.texto === T_TARDE, '21/12, 5:10 pm con la entrega de 5200$ ya marcada: Total $4,580.00 (antes -$620.00)', '-> ' + JSON.stringify(m2.texto));
  const m3 = resumen('corte', '19:30', [['Bolívares', 640], ['Guayaquil', 1390], ['Pichincha', 3250], ['Cobros', 1311.25]], F_MANANA.concat(F_TARDE, [ENT1, ENT2], F_NOCHE), m2.ultimo_valor);
  chk(m3.texto === ['Corte hasta las 19:30', 'Bolívares: $640.00', 'Guayaquil: $1,390.00', 'Pichincha: $3,250.00', 'Cobros: $1,311.25', 'Total: $6,591.25'].join(SALTO), '21/12, 7:36 pm: Total $6,591.25 (antes -$3,088.75)', '-> ' + JSON.stringify(m3.texto));
  chk(!resumen('corte', '19:28', [['Cobros', 0]], F_MANANA.concat(F_TARDE, [ENT1, ENT2]), m2.ultimo_valor), 'solo entregas nuevas: no sale ningun resumen');
  const m4 = resumen('cierre', '21:04', [['Produbanco', 500], ['Pacífico', 300], ['Bolívares', 640], ['Guayaquil', 2360], ['Pichincha', 5060], ['Cobros', 7918.65]], F_MANANA.concat(F_TARDE, F_NOCHE, [ENT1, ENT2, ENT3]), m3.ultimo_valor);
  chk(/Menos gastos: -\$20\.00\nMenos entregas: -\$16,680\.00\nTotal: \$98\.65$/.test(m4.texto), 'el CIERRE del dia queda igual: "Menos entregas" y Total $98.65', '-> ' + JSON.stringify(m4.texto));

  const rEnt = correr('Entrega a marcelo 11770', { modo: 'real', grupo: GRP_COBROS, extra: { jid: COBROS_JID } });
  chk(rEnt.envios.some(e => Array.isArray(e.entregas) && e.entregas[0].cobrador === 'entrega_jk' && e.entregas[0].monto_usd === 11770),
      '"Entrega a marcelo 11770" en COBROS tambien se guarda en entregas_cobradores (entrega_jk)', '-> ' + JSON.stringify(rEnt.envios.map(e => e.entregas)));

  // 6) (20/12) Una @mencion o un telefono NO es un monto: el 18/12 la nota "@<telefono> no paso (-$ entregas)" (sin emoji, info
  //    para el cobrador) se anoto como "COBROS ENTREGA -<15 cifras>$" y tumbo el cierre del dia de todos los bancos. (Numeros inventados.)
  const vigCobros = texto => new Function('$input', '$', code('Vigilar Vencimiento'))(
    { first: () => ({ json: {} }) },
    n => ({ first: () => ({ json: n === 'Decidir' ? { grupo_jid: COBROS_JID, mensaje_id: 'TEL1', texto, fecha_mensaje: new Date().toISOString(), datos: { registros: [], autor_nombre: 'Kelvin' } } : n === 'Guardar en Supabase' ? { id: 1 } : { grupo: GRP_COBROS } }) })
  ).map(i => i.json);
  const vTel = vigCobros('@111222333444555 no paso (-$ entregas)');
  chk(vTel.length === 0, '"@<telefono> no paso (-$ entregas)" en COBROS NO se anota (la mencion no es un monto)', '-> ' + JSON.stringify(vTel));
  const vTel2 = vigCobros('Entrega a @111222333444555 500 ✅');
  chk(vTel2.length === 1 && vTel2[0].resumen.startsWith('COBROS ENTREGA -500$'), '"Entrega a @<telefono> 500 ✅" toma 500, no el telefono', '-> ' + JSON.stringify(vTel2));
  const vTel3 = vigCobros('Entrega a pedro 0991234567 ✅');
  chk(vTel3.length === 0, '"Entrega a pedro <telefono de 10 cifras> ✅" sin monto NO se anota', '-> ' + JSON.stringify(vTel3));
  const vGrande = vigCobros('250000$ / Ingreso ✅');
  chk(vGrande.length === 0, 'un monto de mas de 100.000$ en COBROS no se anota (no es un monto real)', '-> ' + JSON.stringify(vGrande));
  const rTel = correr('@111222333444555 no paso (-$ entregas)', { modo: 'real', grupo: GRP_COBROS, extra: { jid: COBROS_JID } });
  chk(!rTel.envios.some(e => Array.isArray(e.entregas) && e.entregas.length), '"@<telefono> no paso (-$ entregas)" NO se guarda en entregas_cobradores', '-> ' + JSON.stringify(rTel.envios.map(e => e.entregas)));
  const rTel2 = correr('Entrega a @111222333444555 300', { modo: 'real', grupo: GRP_COBROS, extra: { jid: COBROS_JID } });
  chk(rTel2.envios.some(e => Array.isArray(e.entregas) && e.entregas[0].monto_usd === 300), '"Entrega a @<telefono> 300" se guarda con 300 (no con el telefono)', '-> ' + JSON.stringify(rTel2.envios.map(e => e.entregas)));
}

console.log('');
console.log('=== 47) RST EN FOTO (Kelvin, 20/12, caso Luis Prueba): foto + texto se procesa; foto sola o foto + datos sueltos -> "todo escrito" ===');
{
  const TXT_FOTO = 'Para procesar su RST, por favor envíelo todo escrito en un solo mensaje, con el nombre del banco. No se aceptan fotos.';
  const RCT_GYE = ['Primer Código: 2403', 'Segundo Código: 2790', 'Celular: 0990000005', '$320'].join(SALTO);
  // 1) foto con el RCT bien escrito en el pie, sin banco: se pregunta "¿es de Guayaquil?"
  let p = real(RCT_GYE, { extra: { imagen: true } });
  chk(p.fila.tipo === 'captura' && bancos(p).length === 0 && clienteTxt(p).length === 1 && /^¿Su retiro de 320\$ es de Guayaquil\?/.test(clienteTxt(p)[0].texto)
      && p.envios.every(e => e.estado_fila === 'confirmar_banco'), 'foto + RCT escrito sin banco: pregunta "¿Su retiro de 320$ es de Guayaquil?" y queda en confirmar_banco',
      '-> ' + JSON.stringify(p.envios.map(e => [e.etapa, e.estado_fila, e.texto])));
  // 2) el "Sí" del cliente: antes no encontraba la fila (era 'captura') y no hacia nada; ahora se publica en GUAYAQUIL
  const fechaDe = desdeMin => new Date((1795000000 + n + 1) * 1000 - desdeMin * 60000).toISOString();
  const PEND_FOTO = () => ({ id: 801, mensaje_id: 'FOTOGYE', tipo: 'captura', banco: null, autor_rol: 'cliente', autor_numero: '593990000001', estado: 'confirmar_banco',
                             fecha_mensaje: new Date(new Date(ABIERTO).getTime() - 4 * 60000).toISOString(), datos: entender(RCT_GYE, { imagen: true }).datos });   // (el "si" mira los ultimos 30 min del reloj)
  p = real('Si', { recientes: [PEND_FOTO()] });
  chk(bancos(p).length === 1 && DEST_DE(bancos(p)[0].jid) === 'GUAYAQUIL' && /2403/.test(bancos(p)[0].texto) && p.envios.some(e => e.fila_id === 801),
      'con el "Si" el retiro que vino en FOTO se publica en GUAYAQUIL (y se anota en esa fila)', '-> ' + JSON.stringify(p.envios.map(e => [e.etapa, DEST_DE(e.jid), e.fila_id])));
  p = real('Si', { recientes: [PEND_FOTO()], extra: { cita: 'PREGUNTA1' } });
  chk(bancos(p).length === 1 && DEST_DE(bancos(p)[0].jid) === 'GUAYAQUIL', '...tambien si el "Si" cita la pregunta del bot', '-> ' + JSON.stringify(p.envios.map(e => [e.etapa, DEST_DE(e.jid)])));
  p = real('no', { recientes: [PEND_FOTO()] });
  chk(bancos(p).length === 0 && clienteTxt(p).length === 1 && /verifique, corrija/.test(clienteTxt(p)[0].texto), '...con un "no" se le pide que lo mande de nuevo');
  p = real('Si', { recientes: [Object.assign(PEND_FOTO(), { estado: 'publicado' })] });
  chk(bancos(p).length === 0, 'una foto que NO estaba esperando el "sí" no se publica con un "Si"');
  p = real('Si', { recientes: [Object.assign(PEND_FOTO(), { estado: '' , datos: {} })] });
  chk(bancos(p).length === 0 && !p.envios.some(e => e.etapa === 'cliente'), 'la foto de un pago (sin RST) no se toca con un "Si"');
  // 3) foto con el RST completo escrito y con el banco: se publica directo (como antes)
  p = real(['Guayaquil', 'C1: 2403', 'C2: 2790', 'Celular: 0990000005', 'Monto: 320'].join(SALTO), { extra: { imagen: true } });
  chk(bancos(p).length === 1 && DEST_DE(bancos(p)[0].jid) === 'GUAYAQUIL' && !clienteTxt(p).some(e => e.texto === TXT_FOTO), 'foto + RST completo escrito con el banco: se publica directo, sin pedir texto');
  // 4) SOLO la foto (la IA dice que es un RST): "todo escrito, no se aceptan fotos"
  p = correr('', { modo: 'real', extra: { imagen: true }, foto: { tipo: 'rst', monto: 320, moneda: 'USD', banco: 'Guayaquil', codigo: 'no visible' } });
  chk(bancos(p).length === 0 && clienteTxt(p).length === 1 && clienteTxt(p)[0].texto === TXT_FOTO && clienteTxt(p)[0].citar && p.envios.every(e => e.estado_fila === 'pide_texto'),
      'solo la FOTO de un RST: "' + TXT_FOTO.slice(0, 40) + '..." citando la foto, fila en pide_texto', '-> ' + JSON.stringify(p.envios.map(e => [e.etapa, e.estado_fila, e.texto])));
  p = correr('', { modo: 'real', extra: { imagen: true }, foto: { tipo: 'otra' } });
  chk(!clienteTxt(p).length, 'una foto cualquiera (no es RST) no recibe ese mensaje');
  p = correr('', { modo: 'real', extra: { imagen: true, numero: '593990000003' }, foto: { tipo: 'rst', monto: 320 } });
  chk(!clienteTxt(p).length, 'la foto de un RST que manda la OPERADORA no recibe ese mensaje');
  p = correr('', { extra: { imagen: true }, foto: { tipo: 'rst', monto: 320 } });
  chk(p.envios.length === 1 && p.envios[0].jid === AVISOS && p.envios[0].texto.includes(TXT_FOTO), 'en ENSAYO la respuesta sale como vista previa en avisos', '-> ' + JSON.stringify(p.envios.map(e => [e.jid, e.texto])));
  // 5) la foto y DESPUES los datos sueltos: se le repite "todo escrito" (una sola vez por foto)
  const FOTO_SOLA = (min, extra) => Object.assign({ id: 802, mensaje_id: 'FOTOSOLA', tipo: 'captura', autor_rol: 'cliente', autor_numero: '593990000001', estado: 'pide_texto', fecha_mensaje: fechaDe(min), datos: {} }, extra || {});
  for (const suelto of ['0990000005', 'Código 2403', '320$', 'C1 2403 C2 2790', 'Guayaquil', 'cedula 0900000010']){
    p = real(suelto, { recientes: [FOTO_SOLA(2)] });
    chk(bancos(p).length === 0 && clienteTxt(p).length === 1 && clienteTxt(p)[0].texto === TXT_FOTO && p.envios.every(e => e.estado_fila === 'pide_texto'),
        'foto del RST y después "' + suelto + '": se le repite que lo mande todo escrito', '-> ' + JSON.stringify(p.envios.map(e => [e.etapa, e.texto])));
  }
  const YA = { id: 803, mensaje_id: 'SUELTO1', tipo: 'otro', autor_rol: 'cliente', autor_numero: '593990000001', estado: 'pide_texto', fecha_mensaje: fechaDe(1), datos: {} };
  p = real('Código 2403', { recientes: [YA, FOTO_SOLA(3)] });
  chk(!p.envios.length, '...pero una sola vez: si ya se le dijo después de esa foto, el siguiente dato suelto no se contesta', '-> ' + JSON.stringify(p.envios.map(e => e.texto)));
  p = real('0990000005', { recientes: [FOTO_SOLA(15)] });
  chk(!p.envios.length, 'si la foto fue hace más de 10 minutos, el dato suelto no se contesta');
  p = real('0990000005', {});
  chk(!p.envios.length, 'un dato suelto sin foto antes no se contesta (como antes)');
  p = real('gracias', { recientes: [FOTO_SOLA(2)] });
  chk(!p.envios.length, 'un "gracias" después de la foto no se contesta');
  p = real('0990000005', { recientes: [FOTO_SOLA(2, { autor_numero: '593990000099' })] });
  chk(!p.envios.length, 'la foto de OTRA persona del grupo no cuenta');
  p = real(['Guayaquil', 'C1: 2403', 'C2: 2790', 'Celular: 0990000005', 'Monto: 320'].join(SALTO), { recientes: [FOTO_SOLA(2)] });
  chk(bancos(p).length === 1 && DEST_DE(bancos(p)[0].jid) === 'GUAYAQUIL' && !clienteTxt(p).some(e => e.texto === TXT_FOTO), 'después de la foto manda el RST completo escrito: se publica normal');
}

console.log('');
console.log('=== EL BOT DEVUELVE EL SALUDO, COMO EL DETAL (Kelvin, 21/12: "que sea amable y educado") ===');
{
  // una fila de "Retiros Recientes" del MISMO cliente, de hace "min" minutos (contra la hora del mensaje que se prueba)
  let k = 0;
  const previo = (min, extra) => Object.assign({ id: 9000 + (++k), mensaje_id: 'PREVIO' + k, autor_numero: '593990000001', autor_rol: 'cliente',
    tipo: 'otro', texto: 'ok', estado: '', fecha_mensaje: new Date((1795000000 + n + 1) * 1000 - min * 60000).toISOString(), datos: {} }, extra || {});
  const TARDE = '2026-11-24T20:00:00Z';     // 3:00 pm en Ecuador
  const txt = r => r.envios.filter(e => e.etapa === 'cliente' && e.tipo === 'texto').map(e => e.texto);
  let r = real('Buenas tardes', { hora: TARDE });
  chk(r.pasa && txt(r).length === 1 && txt(r)[0] === 'Buenas tardes 👋 ¿En qué puedo ayudarle hoy?' && r.envios[0].jid === GRUPO.grupo_jid && r.envios[0].estado_fila === 'saludado',
      '"Buenas tardes" solo: "Buenas tardes 👋 ¿En qué puedo ayudarle hoy?" (como el detal)', '-> ' + JSON.stringify(txt(r)));
  r = real('hola', { hora: ABIERTO });
  chk(txt(r)[0] === 'Buenos días 👋 ¿En qué puedo ayudarle hoy?', '"hola" a las 10 am: "Buenos días"', '-> ' + JSON.stringify(txt(r)));
  r = real('Hola amigo', { hora: CERRADO });
  chk(txt(r)[0] === 'Buenas noches 👋 ¿En qué puedo ayudarle hoy?', '"Hola amigo" a las 10 pm: "Buenas noches"', '-> ' + JSON.stringify(txt(r)));
  r = real('Buenos días', { hora: TARDE });
  chk(txt(r)[0] === 'Buenos días 👋 ¿En qué puedo ayudarle hoy?', 'si dice "buenos días" se le contesta igual aunque aquí sea de tarde (puede estar en otro país)', '-> ' + JSON.stringify(txt(r)));
  r = real('Buenas tardes, cómo está?', { hora: TARDE });
  chk(txt(r)[0] === 'Buenas tardes 👋 Bien, gracias 🙏 ¿En qué puedo ayudarle hoy?', '"¿cómo está?": "Bien, gracias 🙏"', '-> ' + JSON.stringify(txt(r)));
  // el caso de la captura: manda la foto y DESPUES saluda -> el saludo sale despues, sin la pregunta (ya hay algo en curso)
  r = real('Buenas tardes', { hora: TARDE, recientes: [previo(1, { tipo: 'captura', texto: '' })] });
  chk(txt(r).length === 1 && txt(r)[0] === 'Buenas tardes 👋', 'saluda DESPUÉS de mandar la foto: "Buenas tardes 👋" (sin preguntar en qué le ayuda)', '-> ' + JSON.stringify(txt(r)));
  // ya habia saludado hace un rato: no se repite
  r = real('Buenas tardes', { hora: TARDE, recientes: [previo(40, { texto: 'Hola buenas' })] });
  chk(txt(r).length === 0, 'si ya saludó en las últimas 2 horas, no se le saluda otra vez', '-> ' + JSON.stringify(txt(r)));
  r = real('Buenas tardes', { hora: TARDE, recientes: [previo(150, { texto: 'Hola buenas' })] });
  chk(txt(r).length === 1, '...pero si fue hace más de 2 horas, sí', '-> ' + JSON.stringify(txt(r)));
  // saluda y en el mismo mensaje manda un RST incompleto: el saludo va delante de lo que se le pide
  r = real(['Buenas tardes', 'Pichincha', 'Código: 5478', 'Monto: $200'].join(SALTO), { hora: TARDE });
  chk(txt(r).length === 1 && /^Buenas tardes 👋 Faltan estos datos para tu RST de Pichincha/.test(txt(r)[0]), 'saludo + RST incompleto: "Buenas tardes 👋 Faltan estos datos..." (un solo mensaje)', '-> ' + JSON.stringify(txt(r)));
  // saluda con un RST completo: se publica normal y se le devuelve el saludo
  r = real(['Buenas tardes', 'Pichincha', 'Código: 5478', 'Teléfono: 0990000004', 'Monto: $200'].join(SALTO), { hora: TARDE });
  chk(bancos(r).length === 1 && txt(r).length === 1 && txt(r)[0] === 'Buenas tardes 👋', 'saludo + RST completo: se publica y se le devuelve el saludo', '-> ' + JSON.stringify(txt(r)));
  // la foto con "Para procesar su RST..." y el saludo en el mismo mensaje
  r = real('Buenas tardes, retiro sin tarjeta Pichincha', { hora: TARDE, extra: { imagen: true } });
  chk(txt(r).length === 1 && txt(r)[0] === 'Buenas tardes 👋 Para procesar su RST, por favor envíelo todo escrito en un solo mensaje, con el nombre del banco. No se aceptan fotos.',
      'saludo en la foto: "Buenas tardes 👋 Para procesar su RST, por favor..."', '-> ' + JSON.stringify(txt(r)));
  // a quien NO se le saluda
  r = real('Buenas tardes', { hora: TARDE, extra: { numero: '593990000003' } });
  chk(r.envios.length === 0, 'la operadora (o Kelvin) saluda en el grupo: el bot no le contesta', '-> ' + JSON.stringify(r.envios.map(e => e.texto)));
  r = correr('Buenas tardes', { modo: 'real', hora: TARDE, grupo: Object.assign({}, GRUPO, { proveedor: true }) });
  chk(r.envios.length === 0, 'a un proveedor tampoco', '-> ' + JSON.stringify(r.envios.map(e => e.texto)));
  r = correr('Buenas tardes', { modo: 'real', hora: TARDE, grupo: BANCO_GRUPO, extra: { jid: BANCO_GRUPO.grupo_jid, numero: '593990000009' } });
  chk(!r.envios.some(e => /👋/.test(e.texto || '')), 'en un grupo de banco tampoco', '-> ' + JSON.stringify(r.envios.map(e => e.texto)));
  for (const t of ['buenas noticias, ya pagué', 'ok gracias', 'Pásame la tasa de hoy por favor, buenas tardes y gracias'])
    chk(!txt(real(t, { hora: TARDE })).some(x => /👋/.test(x)), 'no es un saludo al principio: "' + t + '" -> no se saluda');
}

console.log('');
console.log('=== 23/12: EL CLIENTE PIDE SU DEUDA ACTUALIZADA ===');
{
  const ABRE = 'Claro, nuestra operadora le envía su deuda apenas la actualice. Denos un momento, por favor 🙏';
  const CIERRA = 'Claro. En este momento estamos cerrados; al abrir, nuestra operadora le envía su deuda actualizada 🙏';
  const alCli = r => r.envios.filter(e => e.jid === GRUPO.grupo_jid).map(e => e.texto);
  const da = r => r.envios.some(e => e.estado_fila === 'deuda_pedida' || /le envía su deuda/.test(e.texto || ''));
  let r = real('Buen día porfiis me puedes pasar mi deuda actualizada');
  chk(r.envios.length === 1 && alCli(r)[0] === 'Buenos días 👋 ' + ABRE && r.envios[0].estado_fila === 'deuda_pedida', 'saluda y pide su deuda: un solo mensaje, con el saludo delante', '-> ' + JSON.stringify(r.envios));
  for (const t of ['me pasas mi deuda?', 'Cuánto te debo?', 'cuanto debo en total', 'cuanto es lo que debo', 'mi deuda porfa', 'pásame el estado de cuenta', 'quiero saber mi saldo', 'me envías mi saldo actualizado por favor',
    'dime cuanto les debo', 'actualízame la deuda', 'me pasas mi deuda para pagar', 'pasame la cuenta de lo que debo']){
    r = real(t);
    chk(r.envios.length === 1 && alCli(r)[0] === ABRE && r.envios[0].estado_fila === 'deuda_pedida', 'pide su deuda: "' + t + '"', '-> ' + JSON.stringify(r.envios));
  }
  for (const t of ['te paso para pagar la deuda', 'ya pagué mi deuda', 'cuanto debo pagar por 200$ a colombia', 'cuánto debo enviar?', 'mi deuda es 300$', 'un cliente me debe la deuda', 'recarga de saldo', 'no tengo deuda',
    'me pasas la cuenta', 'tasa para colombia?', 'ok gracias']){
    r = real(t);
    chk(!da(r), 'no está pidiendo su deuda: "' + t + '"', '-> ' + JSON.stringify(r.envios));
  }
  r = real('me pasas mi deuda?', { hora: CERRADO });
  chk(r.envios.length === 1 && alCli(r)[0] === CIERRA, 'cerrados: se le dice que se la envían al abrir', '-> ' + JSON.stringify(r.envios));
  const hace5 = new Date((1795000000 + n + 1) * 1000 - 5 * 60000).toISOString();
  r = real('me pasas mi deuda?', { recientes: [{ id: 9900, mensaje_id: 'DEUDA1', autor_numero: '593990000001', autor_rol: 'cliente', tipo: 'otro', texto: 'mi deuda porfa', estado: 'deuda_pedida', fecha_mensaje: hace5, datos: {} }] });
  chk(!r.envios.length, 'si la pidió hace 5 minutos, no se le repite', '-> ' + JSON.stringify(r.envios));
  r = real('me pasas mi deuda?', { extra: { numero: '593990000003' } });
  chk(!da(r), 'la operadora no recibe esa respuesta', '-> ' + JSON.stringify(r.envios));
  r = real('me pasas mi deuda?', { grupo: Object.assign({}, GRUPO, { proveedor: true }) });
  chk(!da(r), 'un proveedor tampoco', '-> ' + JSON.stringify(r.envios));
  // "¿cuánto te tengo de lo de ayer?" (Kelvin, 23/12: el bot le preguntó para qué país quería la tasa)
  const DE_AYER = 'Claro, nuestra operadora le envía cuánto es lo de ayer y con qué tasa. Denos un momento, por favor 🙏';
  const TARDE = '2026-11-24T20:00:00Z';
  r = real('Hola cuánto te tengo', { hora: TARDE });
  chk(alCli(r).length === 1 && alCli(r)[0] === 'Buenas tardes 👋 ' + ABRE, '"Hola cuánto te tengo": saludo + su deuda', '-> ' + JSON.stringify(alCli(r)));
  for (const t of ['cuánto te tengo de lo de ayer?', 'Para pagarte lo de ayer', 'Para pagarte los pesos colombiano de ayer', 'cuanto te debo de ayer', 'en cuanto estaba la tasa ayer?', 'a como estaba la tasa de colombia ayer', 'me recuerdas la tasa de ayer', 'cual fue la tasa de ayer?']){
    r = real(t, { hora: TARDE });
    chk(alCli(r).length === 1 && alCli(r)[0] === DE_AYER, '"' + t + '": lo de ayer', '-> ' + JSON.stringify(alCli(r)));
  }
  r = real('Nose en cuanto estaba la tasa', { hora: TARDE });
  chk(alCli(r).length === 1 && /^Claro, nuestra operadora le envía cuánto es y con qué tasa\./.test(alCli(r)[0]), '"Nose en cuanto estaba la tasa": no pregunta el país', '-> ' + JSON.stringify(alCli(r)));
  const HACE = (texto, tipo) => ({ id: 9901, mensaje_id: 'AYER1', autor_numero: '593990000001', autor_rol: 'cliente', tipo: tipo || 'otro', texto, estado: '', fecha_mensaje: new Date((1795000000 + n + 1) * 1000 - 60000).toISOString(), datos: {} });
  for (const t of ['De lo de ayer', 'Nose en cuanto estaba la tasa', 'Para pagarte lo de ayer', 'Para pagarte los pesos colombiano de ayer'])
    chk(!alCli(real(t, { hora: TARDE, recientes: [HACE('Hola cuánto te tengo')] })).length, 'ya se le contestó "cuánto te tengo": "' + t + '" no se repite');
  chk(!alCli(real('Para pagar lo de ayer', { hora: TARDE, recientes: [HACE('', 'captura')] })).length, 'después de la foto del pago, "Para pagar lo de ayer" no se contesta');
  for (const t of ['te paso para pagar lo de ayer', 'ya te pagué lo de ayer', 'la tasa es la misma de ayer?', 'cuanto te tengo que pasar para colombia?', 'a como estaba la tasa para colombia?', 'como esta la tasa hoy?'])
    chk(!alCli(real(t, { hora: TARDE })).some(x => /operadora/.test(x)), 'no es su deuda: "' + t + '"', '-> ' + JSON.stringify(alCli(real(t, { hora: TARDE }))));
}

console.log('');
console.log('=== 21/12: EL BOT CONTESTA EN LOS GRUPOS: tasas, cotizaciones, ¿hay moneda? y la cuenta ===');
{
  const alCli = r => r.envios.filter(e => e.jid === GRUPO.grupo_jid);
  const dice = (t, o) => alCli(real(t, o)).map(e => e.texto).join(SALTO + '##' + SALTO);
  const va = (t, rx, etq, o) => { const d = dice(t, o); chk(rx.test(d), etq || '"' + t + '"', '-> ' + JSON.stringify(d)); };
  const calla = (t, o, etq) => { const d = dice(t, o); chk(d === '', (etq || 'se calla: "' + t + '"'), '-> ' + JSON.stringify(d)); };
  // 1) cotizaciones: los numeros a mano (Venezuela 1067: RST -4,5% = 1018,985 · cuenta -5,5% = 1008,315 · $1.000+ -4% = 1024,32)
  va('cuanto son 200$ en bolivares?', /Por \*200\$\*:\n• Con RST: recibe \*203\.797 VES\*\n• Por cuenta: recibe \*201\.663 VES\*/);
  va('cuanto son 1500$ en bs?', /En un solo pedido: recibe \*1\.536\.480 VES\*/, '1.500$: el precio de $1.000+');
  va('cuanto es 100.000 bs en dolares?', /Para que lleguen \*100\.000 VES\*:\n• Con RST: paga \*98,14\$\*\n• Por cuenta: paga \*99,18\$\*/, '100.000 bs: cuantos $ paga');
  va('Hola tienes tasa para 8 millones de pesos colombianos?', /Para que lleguen \*8\.000\.000 COP\*/, '"8 millones de pesos" son 8.000.000');
  va('cuanto es 200$ en usdt?', /Por \*200\$\*:\n• Con RST: recibe \*194 USDT\*\n• Por cuenta: recibe \*191 USDT\*/, 'USDT: 200$ con 3% y 4,5%');
  va('cuanto seria 300$ por zelle?', /Para que lleguen \*300\$\*:\n(?:.*\n)*.*paga \*309\$\*/, 'Zelle SUMA el 3%: para 300$ paga 309$');
  va('tasa para colombia y venezuela?', /Colombia[\s\S]*Venezuela|Venezuela[\s\S]*Colombia/, 'dos paises: las dos tasas');
  va('tasa para colombia?', /¿Cuánto desea\?/, 'sin monto: la tasa y despues cuanto desea');
  // lo que NO contesta (del equipo)
  for (const t of ['la tasa es la misma de ayer?', 'actualiza las tasas porfa', 'dime el precio del usdt para recibir 700 usdt', 'cual es el precio en usdt? ya te lo mande', 'tasa de Peru a Colombia?', 'tasa para ecuador?', 'tasa para euros?', 'me haces mejor tasa para colombia?']) calla(t);
  for (const [k, o] of [['cerrado', { hora: CERRADO }], ['sin hoja', { sinTasas: true }], ['grupo en ensayo', { grupo: Object.assign({}, GRUPO, { publicar: false }) }], ['proveedor', { grupo: Object.assign({}, GRUPO, { proveedor: true }) }]])
    for (const t of ['tasa para colombia?', 'hay usdt?', 'me pasas la cuenta']) if (!(k === 'sin hoja' && t !== 'tasa para colombia?')) calla(t, Object.assign({ monedas: { dia: '2026-11-24', m: { BINANCE: { e: 'si' } } } }, o), k + ': "' + t + '" no se contesta');
  // un pedido con monto no es una pregunta de precio
  chk(real('USDT 120$').envios.every(e => e.estado_fila !== 'tasa_dada'), '"USDT 120$" sigue siendo un pedazo de pedido, no una consulta');
  // 2) ¿hay moneda?
  const M = (m, dia) => ({ monedas: { dia: dia || '2026-11-24', m } });
  va('Hola tienes usdt?', /👋 Sí hay USDT 👍\n🔶 \*Tasa Mayor — USDT\*[\s\S]*¿Cuánto desea\?/, 'hay: "Sí hay", el precio y cuanto desea', M({ BINANCE: { e: 'si' } }));
  va('Bro tendrás USDT quiero 100$', /Sí hay USDT[\s\S]*Por \*100\$\*[\s\S]*Si está de acuerdo/, 'si ya dijo el monto, se le saca la cuenta', M({ BINANCE: { e: 'si' } }));
  va('nada de bs?', /De momento no tenemos bolívares, pero sí tendremos\. Apenas tengamos, publicamos la tasa/, 'no hay: "de momento no tenemos, pero sí tendremos"', M({ Venezuela: { e: 'no' } }));
  // (23/12, Kelvin) "¿van a sacar bolívares hoy?": si VAN A TENER
  const VAN = 'Buenos días ustedes van a sacar bolívares hoy ???';
  va(VAN, /^Buenos días 👋 De momento no tenemos bolívares, pero sí tendremos\. Apenas tengamos, publicamos la tasa 🙏$/, 'van a sacar, y hoy no hay: de momento no', M({ Venezuela: { e: 'no' } }));
  va(VAN, /^Buenos días 👋 Estamos confirmando si hoy tendremos bolívares\. Apenas tengamos, publicamos la tasa 🙏$/, 'van a sacar, y nadie ha dicho nada: estamos confirmando', {});
  va('van a sacar bolivares hoy?', /^Sí hay bolívares 👍/, 'van a sacar, y ya hay', M({ Venezuela: { e: 'si' } }));
  va('van a sacar bolivares hoy?', /Por hoy ya no hay bolívares/, 'van a sacar, y se agotó', M({ Venezuela: { e: 'agotado' } }));
  // el efectivo en Venezuela (28/12): que no hay, salvo que hoy digan "si hay efectivo al mayor"
  const NO_EFE = 'Por ahora no tenemos efectivo en Venezuela 🙏', SI_EFE = 'Sí hay efectivo en Venezuela 👍 ¿En qué ciudad y qué monto?', EFE = (x, dia) => ({ monedas: { dia: dia || '2026-11-24', m: {}, efectivoMayor: x } });
  for (const t of ['hay efectivo en vzla?', 'tienen efectivo en Venezuela?', 'hay efectivo en Mérida?', 'tasa efectivo venezuela?', 'a como el efectivo en venezuela?', 'cuanto cobran por efectivo en caracas?', 'entregan efectivo en vzla', 'hay efectivo para 500$ en Valencia?']) chk(dice(t) === NO_EFE, '"' + t + '": que por ahora no', '-> ' + JSON.stringify(dice(t)));
  chk(dice('Buenos días, hay efectivo en Venezuela?') === 'Buenos días 👋 ' + NO_EFE, '   ...con su saludo', '-> ' + dice('Buenos días, hay efectivo en Venezuela?'));
  chk(dice('hay efectivo en vzla?', M({ Venezuela: { e: 'si' } })) === NO_EFE, '   ...aunque haya bolívares');
  chk(dice('hay efectivo en vzla?', EFE(true)) === SI_EFE && dice('hay efectivo en vzla?', EFE(true, '2026-11-23')) === NO_EFE && dice('hay efectivo en vzla?', EFE(false)) === NO_EFE, 'el día que sí hay al mayor, pide ciudad y monto; lo de ayer no vale');
  for (const t of ['ya entregaron el efectivo en Caracas?', 'me falta el efectivo de Mérida', 'efectivo en Caracas', 'hay efectivo?', 'el señor de Valencia no recibió el efectivo?']) chk(!/efectivo en Venezuela/.test(dice(t)), 'no es esa pregunta: "' + t + '"', '-> ' + dice(t));
  for (const [k, o] of [['cerrado', { hora: CERRADO }], ['grupo en ensayo', { grupo: Object.assign({}, GRUPO, { publicar: false }) }], ['proveedor', { grupo: Object.assign({}, GRUPO, { proveedor: true }) }]]) chk(!/efectivo/.test(dice('hay efectivo en vzla?', o)), k + ': no lo contesta');
  // "si hay bs solo al detal" (26/12): al cliente del mayor se le dice que no hay
  va('hay bs?', /De momento no tenemos bolívares, pero sí tendremos/, 'solo al detal: el mayor dice que no hay', M({ Venezuela: { e: 'si', max: 500, lado: { detal: 'si', mayor: 'no' } } }));
  va('hay bs?', /Sí hay bolívares/, '   ...y solo al mayor: que sí', M({ Venezuela: { e: 'si', lado: { detal: 'no', mayor: 'si' } } }));
  for (const t of ['van a tener bs hoy?', 'hoy sacan bolivares?', 'cuando sacan bolivares?', 'a que hora sacan bs?', 'habrá bolívares hoy?', 'bolivares van a tener hoy?', 'van a trabajar bs hoy?']) va(t, /De momento no tenemos bolívares/, '', M({ Venezuela: { e: 'no' } }));
  for (const t of ['van a sacar los bs de mi pedido?', 'a que hora llegan los bs?', 'cuanto me sacan en bs?', 'van a abrir hoy?', 'ya van a enviar los bs?']) calla(t, M({ Venezuela: { e: 'no' } }));
  // (23/12, Kelvin) solo la moneda ("Tal vez USDT??") y "cuando tengan bs me avisan"
  const NO = id => M({ [id]: { e: 'no' } });
  va('Buenas tardes. Tal vez USDT??', /^Buenas tardes 👋 De momento no tenemos USDT, pero sí tendremos\. Apenas tengamos, publicamos la tasa 🙏$/, '', NO('BINANCE'));
  va('Buenas tardes para peru???', /^Buenas tardes 👋 Sí hay soles 👍/, '', M({ 'Perú': { e: 'si' } }));
  for (const t of ['usdt?', 'Tal vez usdt', 'hoy usdt?', 'de casualidad usdt?']) va(t, /De momento no tenemos USDT/, '', NO('BINANCE'));
  const AVISEN = 'Cuando tengan bs me avisan porfa';
  va('Buenas tarde.\nCuando tengan bs me avisan porfa', /^Buenas tardes 👋 Claro\. De momento no tenemos bolívares; apenas tengamos, publicamos la tasa 🙏$/, 'pide que le avisen, y hoy no hay', NO('Venezuela'));
  va(AVISEN, /^Claro, apenas tengamos bolívares, publicamos la tasa 🙏$/, 'pide que le avisen, y nadie ha dicho nada', {});
  va(AVISEN, /^Claro\. Por hoy ya no hay bolívares; apenas tengamos, publicamos la tasa 🙏$/, 'pide que le avisen, y se agotó', M({ Venezuela: { e: 'agotado' } }));
  va(AVISEN, /^Sí hay bolívares 👍/, 'pide que le avisen, y ya hay', M({ Venezuela: { e: 'si' } }));
  for (const t of ['me avisas cuando haya bs', 'avísame si hay bolivares por favor', 'apenas tengan bs me dicen']) va(t, /^Claro\. De momento no tenemos bolívares; apenas tengamos, publicamos la tasa 🙏$/, '', NO('Venezuela'));
  for (const t of ['me avisas cuando llegue mi pago movil', 'cuando lleguen los bs me avisan', 'me avisas cuando envies los bs', 'ya le avisé al cliente de los bs', 'me avisan cuando paguen', 'bs', 'puedo pagar con nequi?', 'para mi mama en peru?'])
    calla(t, M({ Venezuela: { e: 'no' }, 'Perú': { e: 'no' }, Colombia: { e: 'no' } }));
  va('hay pesos chilenos?', /Sí hay pesos chilenos 👍 \(solo para enviar a Chile\)/, '(23/12) Chile solo envio: se lo dice al cliente', M({ Chile: { e: 'si', solo: 'envio' } }));
  const REC = M({ Chile: { e: 'si', solo: 'recibo' } });
  va('hay pesos chilenos?', /^Por ahora no estamos enviando a Chile, solo recibimos desde allá 🙏$/, '(23/12) Chile solo recibir: no se envia', REC);
  va('tasa para colombia?', /Tasa Mayor — Colombia[\s\S]*Por ahora no estamos enviando a Colombia/, '   ...y al pedir la tasa no le pide el monto', M({ Colombia: { e: 'si', solo: 'recibo' } }));
  va('me pasas la cuenta de Peru', /^Por ahora no estamos recibiendo desde Perú, solo enviamos hacia allá 🙏$/, '(23/12) pide la cuenta de un pais solo envio: no se la pasa', M({ 'Perú': { e: 'si', solo: 'envio' } }));
  va('me pasas la cuenta de Peru', /000-555/, '   ...si es solo recibir, si', M({ 'Perú': { e: 'si', solo: 'recibo' } }));
  va('hay pesos chilenos?', /Sí hay pesos chilenos 👍(?! \()/, '   ...sin esa nota, como siempre', M({ Chile: { e: 'si' } }));
  // (23/12, Kelvin) la columna "País activo" de la hoja
  const HOJA = (o, m) => Object.assign({ tasas: (CSV_TASAS + SALTO + 'Perú,3.4,6,3.6,6,,PE,PEN,Sol,4,4,,Prueba,10,,,,').split(SALTO).map((l, i) => l + ',' + (i ? (o[l.split(',')[0]] || 'Sí') : 'País activo')).join(SALTO) }, m ? M(m) : {});
  va('tasa para colombia?', /^(?:.*👋 )?Por ahora Colombia no está disponible 🙏$/, 'hoja en No: no da la tasa', HOJA({ Colombia: 'No' }));
  va('hay usdt?', /Por ahora USDT no está disponible 🙏$/, '   ...ni dice que hay, aunque el grupo diga que si', HOJA({ USDT: 'No' }, { BINANCE: { e: 'si' } }));
  va('me pasas la cuenta de Peru', /^Por ahora Perú no está disponible 🙏$/, '   ...ni pasa la cuenta', HOJA({ 'Perú': 'No' }));
  va('me pasas la cuenta de Peru', /^Por ahora no estamos recibiendo desde Perú/, 'hoja en Solo envío: no pasa la cuenta', HOJA({ 'Perú': 'Solo envío' }));
  va('me pasas la cuenta de Peru', /000-555/, '   ...en Sí, la pasa', HOJA({}));
  va('tasa para colombia y venezuela?', /Tasa Mayor — Venezuela[\s\S]*Por ahora Colombia no|Por ahora Colombia no[\s\S]*Tasa Mayor — Venezuela/, 'dos paises, uno apagado', HOJA({ Colombia: 'No' }));
  va('tasa para colombia?', /Tasa Mayor — Colombia[\s\S]*¿Cuánto desea\?/, 'todo en Sí: como siempre', HOJA({}));
  va('cuando tengan usdt me avisan porfa', /Por ahora USDT no está disponible 🙏$/, '"cuando tengan me avisan" con la hoja en No', HOJA({ USDT: 'No' }));
  va('cuando tengan pesos colombianos me avisan', /Claro, apenas tengamos [^;]*, publicamos la tasa 🙏$/, '   ...y con Solo envío, sin nada dicho hoy', HOJA({ Colombia: 'Solo envío' }));
  const APAGADO_HOY = HOJA({ Venezuela: 'No' }, { Venezuela: { e: 'no', hoja: 'no', tHoja: 1 } });      // "no hay bs" en el grupo de ordenes
  va('Cuando tengan bs me avisan porfa', /Claro\. De momento no tenemos bolívares; apenas tengamos, publicamos la tasa 🙏$/, '"no hay bs" dicho hoy (la hoja quedo en No): le dice que al tener se publica', APAGADO_HOY);
  va('hay bs?', /De momento no tenemos bolívares, pero sí tendremos/, '   ..."hay bs?"', APAGADO_HOY);
  va('tasa para venezuela?', /De momento no tenemos bolívares, pero sí tendremos 🙏$/, '   ...y no le da la tasa', APAGADO_HOY);
  calla('hay pesos colombianos?', HOJA({ Colombia: 'Solo envío' }), 'Solo envío no quiere decir que HAY: si nadie lo ha dicho hoy, se calla');
  va('hay usdt?', /Por hoy ya no hay USDT/, 'agotado', M({ BINANCE: { e: 'agotado' } }));
  chk(!/PEDIDO/.test(dice('Hay $300 por zelle?', M({ ZELLE: { e: 'si' } }))) && /Sí hay Zelle/.test(dice('Hay $300 por zelle?', M({ ZELLE: { e: 'si' } }))), '"Hay $300 por zelle?" es una pregunta, no un pedido');
  va('hay 300$ por zelle?', /Sí hay Zelle/, 'dentro del limite', M({ ZELLE: { e: 'si', max: 500 } }));
  calla('hay 800$ por zelle?', M({ ZELLE: { e: 'si', max: 500 } }), 'pide mas de lo que hay: se calla (y no dice el limite)');
  calla('hay usdt?', {}, 'nadie lo ha dicho hoy: se calla');
  calla('hay usdt?', M({ BINANCE: { e: 'si' } }, '2026-11-23'), 'lo de AYER no vale: se calla');
  calla('hay bs?', M({ BINANCE: { e: 'si' } }), 'le dijeron de USDT, no de bs: se calla');
  // (24/12) "tienes envío para Colombia": envío (sustantivo) no es "envió" / "te envío el pago"
  for (const t of ['Tienes envío para Colombia', 'tienes envio para colombia?', 'Hay envío a Colombia?', 'Buenas, tienen envíos para Colombia?'])
    va(t, /Sí hay pesos colombianos[\s\S]*Tasa Mayor — Colombia/, '"' + t + '" pregunta si hay', M({ Colombia: { e: 'si' } }));
  va('Tienes envío para Colombia', /De momento no tenemos pesos colombianos/, '   ...y si no hay, lo dice', M({ Colombia: { e: 'no' } }));
  calla('Tienes envío para Colombia', {}, '   ...y si nadie lo ha dicho hoy, se calla');
  for (const t of ['Ya se envió lo de Colombia?', 'Ya te envío el pago de Colombia', 'Tienes envío pendiente de Colombia?', 'Tienes mi envío de Colombia?', 'Tienes el envío para Colombia pendiente?'])
    calla(t, M({ Colombia: { e: 'si' } }), '"' + t + '" es de un pago suyo: se calla');
  // (28/12) "ayúdame con un envío a Colombia": pide enviar, se le da la tasa
  for (const t of ['Ayúdame con un envío a Colombia', 'tengo un envio para colombia', 'Envío a Colombia', 'Buenas, necesito un envío para Colombia por favor', 'quiero hacer un giro a Colombia'])
    va(t, /Tasa Mayor — Colombia[\s\S]*¿Cuánto desea\?/, '"' + t + '": la tasa y cuánto desea', M({ Colombia: { e: 'si' } }));
  va('Ayúdame con un envío a Colombia', /Por ahora Colombia no está disponible 🙏$/, '   ...con el país apagado en la hoja, lo dice', HOJA({ Colombia: 'No' }));
  va('Ayúdame con un envío a Colombia', /Ahorita no hay pesos colombianos/, '   ...y si hoy no hay, lo dice', M({ Colombia: { e: 'no' } }));
  {
    const PED = min => ({ recientes: [{ id: 9950, mensaje_id: 'PED1', autor_numero: '593990000001', autor_rol: 'cliente', tipo: 'beneficiario', texto: 'pedido inventado', estado: '', fecha_mensaje: new Date((1795000000 + n + 1) * 1000 - min * 60000).toISOString(), datos: {} }] });
    calla('Envío a Colombia', PED(1), '   ...si acaba de mandar su pedido, no se le manda la tasa');
    va('Envío a Colombia', /Tasa Mayor — Colombia/, '   ...si el pedido fue hace 20 minutos, sí', PED(20));
    va('tasa para colombia?', /Tasa Mayor — Colombia/, '   ...y si pide la tasa con esa palabra, siempre', PED(1));
  }
  for (const t of ['ya te envío el pago', 'ya se envió lo de Colombia?', 'tengo un envío pendiente de Colombia', 'ayúdame con mi envío a Colombia que no ha llegado', 'Me ayudas con ese envío a Colombia', 'tengo un envío a Colombia pendiente', 'ya hice el envío a Colombia'])
    calla(t, M({ Colombia: { e: 'si' } }), '"' + t + '" es de algo suyo: se calla');
  calla('hay bs en efectivo?', M({ Venezuela: { e: 'si' } }), 'el efectivo lo contesta el equipo');
  calla('Tienes Zelle 1-1', M({ ZELLE: { e: 'si' } }), 'un precio especial (1-1) lo contesta el equipo');
  va('tasa para usdt?', /Tasa Mayor — USDT[\s\S]*Ahorita no hay USDT/, 'pregunta la tasa y hoy no hay: no le pide el monto', M({ BINANCE: { e: 'no' } }));
  // 2b) (22/12) el limite baja con los pedidos que van en los grupos del pais (saldo_moneda.js; el detalle, en test_saldo_moneda.mjs)
  {
    const T = Date.parse(ABIERTO) - 3600000, P = (id, usd) => ({ id, mensaje_id: 'P' + id, tipo: 'beneficiario', fecha_mensaje: new Date(T + id * 1000).toISOString(), texto: '0102' + String(id).padStart(16, '0') + SALTO + 'Persona Prueba' + SALTO + usd + '$', datos: { grupo_nombre: 'VENEZUELA' } });
    const con = (filas, max) => Object.assign(M({ Venezuela: { e: 'si', max: max || 3000, t: T } }), { filasMoneda: filas });
    va('hay bs?', /^Sí hay bolívares/, 'quedan 1000: dice que hay', con([P(1, 2000)]));
    chk(!/3\.?000|1\.?000\$ (?!\+)|quedan/.test(dice('hay bs?', con([P(1, 2000)]))), '   ...y no le dice cuanto queda');
    va('hay bs para 900$?', /Sí hay bolívares/, 'pide menos de lo que queda', con([P(1, 2000)]));
    calla('hay bs para 1200$?', con([P(1, 2000)]), 'pide 1200 y quedan 1000: se calla');
    calla('hay bs?', con([P(1, 2000), P(2, 1000)]), 'agotado: se calla');
    va('tasa para venezuela?', /Venezuela[\s\S]*¿Cuánto desea\?/, 'agotado: la tasa la sigue dando', con([P(1, 3000)]));
    const VEN = { tipo: 'destino', nombre: 'VENEZUELA', grupo_jid: '120363000000000199@g.us', operadora_whatsapp: '593990000003' };
    const pasa = filas => correr('CLIENTE' + SALTO + 'RST' + SALTO + '01020000000000000077' + SALTO + 'Persona Prueba' + SALTO + '500$', Object.assign({ modo: 'real', grupo: VEN, extra: { jid: VEN.grupo_jid, numero: '593990000003' } }, con(filas)));
    const cruza = pasa([P(1, 2600), P(77, 500)]).envios, falta = pasa([P(1, 1000), P(77, 500)]).envios, ya = pasa([P(1, 3000), P(77, 500)]).envios;
    chk(cruza.length === 1 && cruza[0].jid === AVISOS && /ya se agotó: bolívares/.test(cruza[0].texto) && cruza[0].estado_fila === 'visto', 'el pedido que la agota: UN aviso, solo al grupo de avisos', JSON.stringify(cruza));
    chk(!falta.length && !ya.length, 'antes de agotarse, o ya agotada: no avisa', JSON.stringify([falta, ya]));
  }
  // 3) la cuenta (martes: Produbanco MAYOR; el sabado solo Pichincha/Guayaquil)
  for (const t of ['me pasas la cuenta', 'Me pasas la cuenta', 'En que cuenta te deposito? Quiero 150$', 'Mándame porfa la cuenta de hoy', 'Pásame la cta para depositarte 300$', 'cuenta para transferencia', 'Me da la cuenta para pagarle lo que debo', 'Bro la cuenta disponible?', 'Cuenta ecuador']){
    const e = alCli(real(t));
    chk(e.length === 2 && /Le paso la cuenta de Ecuador/.test(e[0].texto) && /CUENTA AUTORIZADA[\s\S]*Válida solo hoy, martes 24 de noviembre[\s\S]*000-222/.test(e[1].texto) && !/000-(111|333|444)/.test(e[1].texto), 'la cuenta: "' + t + '"', '-> ' + JSON.stringify(e.map(x => x.texto)));
  }
  for (const t of ['Buenas tardes me das la cuenta para recibir en Colombia', 'Cuenta para depositar en pesos colombianos', 'Cuenta Colombia', 'me pasas la cuenta de nequi por favor']){
    const e = alCli(real(t));
    chk(e.length === 2 && /Le paso la cuenta de Colombia/.test(e[0].texto) && /Válida solo hoy, martes 24 de noviembre[\s\S]*000-444/.test(e[1].texto) && !/000-(111|222|333)/.test(e[1].texto), 'la cuenta de Colombia: "' + t + '"', '-> ' + JSON.stringify(e.map(x => x.texto)));
  }
  for (const [t, p, num] of [['Cuenta peru', 'Perú', '555'], ['me pasas la cuenta de Perú para depositar', 'Perú', '555'], ['me pasas la cuenta de Venezuela', 'Venezuela', '666'], ['cuenta banesco porfa', 'Venezuela', '666'], ['pasame una cuenta en bs', 'Venezuela', '666']]){
    const e = alCli(real(t));
    chk(e.length === 2 && e[0].texto.includes('cuenta de ' + p + ' ') && e[1].texto.includes('000-' + num) && (e[1].texto.match(/000-/g) || []).length === 1 && !/0\.000/.test(e[1].texto), 'la cuenta de ' + p + ': "' + t + '"', '-> ' + JSON.stringify(e.map(x => x.texto)));
  }
  // (30/12) las formas de usted y ustedes, con y sin país
  for (const [t, p] of [['Porfa pásenme una cuenta para depositar pesos colombianos', 'Colombia'], ['Pásenme la cuenta', 'Ecuador'], ['me pasen la cuenta de Colombia por favor', 'Colombia'], ['mándenme la cuenta de Perú', 'Perú'], ['que me manden la cuenta por favor', 'Ecuador'],
    ['envíenme la cuenta', 'Ecuador'], ['me envíen una cuenta de nequi', 'Colombia'], ['Denme la cuenta', 'Ecuador'], ['me den la cuenta para pagar', 'Ecuador'], ['regálenme una cuenta de Colombia', 'Colombia'], ['indíquenme la cuenta', 'Ecuador'], ['compártanme la cuenta de Perú', 'Perú'],
    ['facilítenme una cuenta por favor', 'Ecuador'], ['Páseme la cuenta', 'Ecuador'], ['me pase la cuenta por favor', 'Ecuador'], ['mándeme la cuenta de Colombia', 'Colombia'], ['envíeme la cuenta', 'Ecuador'], ['Deme la cuenta para depositar', 'Ecuador']]){
    const e = alCli(real(t));
    chk(e.length === 2 && e[0].texto.includes('Le paso la cuenta de ' + p + ' '), 'usted / ustedes: "' + t + '" -> ' + p, '-> ' + JSON.stringify(e.map(x => x.texto)));
  }
  for (const t of ['ya te pasé la cuenta', 'le pasé la cuenta', 'Pasé la cuenta de Colombia', 'mandé una cuenta', 'le envié la cuenta de nequi', 'no me pasen esa cuenta', 'no me pasen la cuenta todavía', 'no manden la cuenta', 'que no se den cuenta', 'pásenme esta cuenta', 'pásenme una cuenta para enviar a Venezuela',
    'pásenme la cuenta de Colombia o Perú', 'pásenme una cuenta para usdt', 'mándenme la cuenta de zelle']) calla(t);
  const chi = real('me pasas la cuenta de Chile');
  chk(!alCli(chi).length && chi.envios.some(e => e.jid === AVISOS && /una de Chile MAYOR/.test(e.texto)), 'Chile no esta en la hoja: al cliente nada, y avisa al equipo');
  va('me pasas la cuenta', /000-111/, 'el sabado: solo Pichincha o Guayaquil', { hora: '2026-11-28T15:00:00Z' });
  for (const t of ['me pasas la cuenta para enviar 200$ a Venezuela', 'dame la cuenta para pagar un envio a Peru', 'cuenta para transferir a Colombia', 'me pasas la cuenta de zelle', 'paso cuenta banesco', 'te paso la cuenta de Colombia', 'pasa a la cuenta de colombia', 'esta cuenta es de Bancolombia', 'me pasas la cuenta de Colombia o Peru', 'Cuenta para usdt', 'Hay que pagar el hotel a esa cuenta', 'Saquen bien la cuenta que ayer faltó', 'La cuenta que se envio sirve para pichincha?', 'manejan cuenta con llave?', 'esta es la cuenta del cliente', 'la cuenta que me diste no sirve', 'Una cuenta banesco']) calla(t);
  const sin = real('me pasas la cuenta', { cuentas: '<html>error</html>' });
  chk(!alCli(sin).length && sin.envios.some(e => e.jid === AVISOS && /no encontré una de Ecuador MAYOR/.test(e.texto)), 'si la hoja falla: al cliente nada, y avisa al equipo', '-> ' + JSON.stringify(sin.envios));
}

console.log('');
console.log('=== 21/12 (revision): RST con puntos, varios RST + correo, ¿cajero dañado?, precio del USDT, ID de Binance ===');
{
  const hace = min => new Date((1795000000 + n) * 1000 - min * 60000).toISOString();
  const txt = r => r.envios.map(e => e.texto || '').join(SALTO);
  // 1) el RST en un renglon, separado con puntos
  for (const t of ['500 Pichincha.  5478.  0990000004.  1710034065', '500 Pichincha. 5478. 0990000004.', 'Pichincha. 5478, 0990000004, 500.']){
    const r = real(t), b = bancos(r)[0];
    chk(!!b && b.jid === ID('PICHINCHA') && /Monto: 500\$/.test(b.texto) && /Código: 5478/.test(b.texto) && /0990000004/.test(b.texto), 'con puntos o comas se publica: "' + t + '"', '-> ' + JSON.stringify(b && b.texto));
  }
  chk(!bancos(real('Pichincha cuenta de ahorros 2200000004. Nombre Apellido. 50$')).length, 'una CUENTA de Pichincha con puntos sigue sin ser un RST');
  chk(!(((entender('Pichincha 0990000004 monto 5478.50') || {}).datos || {}).registros || []).some(x => (x.datos.codigos || []).length), '"5478.50" es un monto, no un código');
  // 2) un correo solo despues de VARIOS RST
  const pago = (id, monto, min) => ({ id, tipo: 'pago', forma: 'rst', monto_usd: monto, detalle: 'RST Pichincha', mensaje_id: 'P' + id, fecha: hace(min) });
  const ped = (id, monto, min) => ({ id, tipo: 'pedido', monto_usd: monto, detalle: 'BINANCE', mensaje_id: 'D' + id, fecha: hace(min) });
  const CORREO = 'cliente.prueba@example.com';
  const mov = r => r.envios.flatMap(e => e.movimientos || []).filter(m => m.tipo === 'pedido').map(m => m.monto_usd).join();
  let r = real(CORREO, { saldo: { saldo_corrido: 0, hoy: [pago(1, 500, 8), pago(2, 370, 2)] } });
  chk(mov(r) === '870' && /¿Este pedido es por los 870\$ de sus 2 RST\?/.test(txt(r)), 'RST de 500$ y de 370$ + un correo solo: pedido de 870$ y se confirma', '-> ' + mov(r) + ' ' + txt(r).slice(0, 200));
  r = real(CORREO, { saldo: { saldo_corrido: 0, hoy: [pago(1, 500, 12), ped(3, 500, 9), pago(2, 370, 2)] } });
  chk(mov(r) === '370' && /de su RST\?/.test(txt(r)), '...si el de 500$ ya tenía su pedido: solo 370$', '-> ' + mov(r));
  r = real(CORREO, { saldo: { saldo_corrido: 0, hoy: [pago(1, 500, 50), pago(2, 370, 2)] } });
  chk(mov(r) === '370', '...un RST de hace 50 min no se suma', '-> ' + mov(r));
  chk(!r.envios.some(e => e.jid === GRUPO.grupo_jid), '...y al cliente no se le escribe nada (los pedidos siguen en ensayo)');
  // 3) ¿es el cajero?
  const PUBC = { cliente_jid: GRUPO.grupo_jid, cliente_nombre: 'Cliente Prueba', id_msg_cliente: 'CLI1', banco: 'Pichincha', tipo: 'rst', fila_id: 60, destino: 'PICHINCHA', n_retiros: 1 };
  const dev = (id, cita, min, texto) => ({ id, mensaje_id: 'DEV' + id, tipo: 'otro', autor_rol: 'otro', texto: texto || 'Verificar y corregir', datos: { cita_id: cita }, fecha_mensaje: hace(min) });
  const cob = (recientes, texto, extra) => correr(texto || 'Verificar y corregir', Object.assign({ modo: 'real', grupo: BANCO_GRUPO, pub: PUBC, recientes, extra: { cita: 'RST1', id: 'COB1', numero: '593990000009' } }, extra || {}));
  const alCli = r => r.envios.filter(e => e.jid === GRUPO.grupo_jid);
  r = cob([]);
  chk(alCli(r).length === 1 && !/cajero/.test(txt(r)), 'el 1er "Verificar" sigue igual: se le pide al cliente');
  r = cob([dev(1, 'RST2', 3)]);
  chk(!alCli(r).length && r.envios.some(e => e.etapa === 'banco' && /otro cajero/.test(e.texto)) && r.envios.some(e => e.jid === AVISOS && /¿Cajero dañado\?.*2 RST/.test(e.texto)), 'el 2do RST distinto en 10 min: al cliente nada, al cobrador "otro cajero" y aviso a Kelvin', '-> ' + txt(r));
  chk(!r.envios.some(e => e.anulaciones) && r.envios.every(e => e.estado_fila === 'publicado'), '...y su abono NO sale del saldo');
  r = cob([dev(1, 'RST2', 5), dev(2, 'RST1', 3)]);
  chk(alCli(r).length === 1 && r.envios.some(e => e.anulaciones), 'si el cobrador insiste con el MISMO RST: ahora sí se le pide al cliente y sale el abono');
  chk(alCli(cob([dev(1, 'RST2', 25)])).length === 1, 'uno de hace 25 min no cuenta');
  chk(alCli(cob([dev(1, 'RST2', 3, 'gracias')])).length === 1, 'otra respuesta que no es "Verificar" no cuenta');
  chk(alCli(cob([dev(1, 'RST2', 3)], 'Se dañó')).length === 1, '"Se dañó" no espera: se le dice al cliente');
  chk(alCli(cob([dev(1, 'RST2', 3)], null, { grupo: Object.assign({}, BANCO_GRUPO, { nombre: 'COBRAR MAÑANA' }) })).length === 1, 'en COBRAR MAÑANA (varios bancos) no aplica');
  // 4) el precio del USDT
  r = real('@123456789012345 rey se que no tiene usdt pero que precio me ofrece es que me habian echo esos rst y no los queria perder');
  chk(alCli(r).length === 1 && /RST: \*3%\*/.test(alCli(r)[0].texto) && /Por cuenta: \*4\.50%\*/.test(alCli(r)[0].texto) && /¿Cuánto desea\?/.test(alCli(r)[0].texto) && !/PEDIDO/.test(txt(r)), 'pregunta el precio del USDT: primero el precio y después cuánto desea; no es un pedido', '-> ' + txt(r));
  for (const [q, o] of [['hay usdt ?', {}], ['que precio tiene el usdt?', { sinTasas: true }], ['que precio tiene el usdt?', { hora: CERRADO }], ['que precio tiene el usdt?', { grupo: Object.assign({}, GRUPO, { publicar: false }) }]])
    chk(!alCli(real(q, o)).length, 'al cliente no se le contesta: "' + q + '" ' + JSON.stringify(Object.keys(o)));
  // 5) el ID de Binance con el numero adelante
  r = real(['123456789 ID', 'Usuario Fulanito', '250$'].join(SALTO));
  chk(/iría a BINANCE/.test(txt(r)) && txt(r).indexOf('123456789' + SALTO) !== -1 && /250/.test(txt(r)) && !/A qué país/.test(txt(r)), '"123456789 ID / Usuario Fulanito / 250$" va a BINANCE con el ID', '-> ' + txt(r).slice(0, 200));
}

console.log('');
console.log('=== FOTO EN HD: llega dos veces (la normal y su copia) y cuenta UNA (26/12) ===');
{
  const PIE = ['Guayaquil', 'Código 1111', 'Codigo 2222', 'Teléfono 0990000001', 'Monto 400'].join(SALTO);
  const CAPT = { grupo_jid: '120363000000000099@g.us', nombre: 'Captures USDT', tipo: 'destino', activo: true };
  const foto = pie => ({ imageMessage: { caption: pie } });
  const copia = (pie, padre, tipo) => ({ messageContextInfo: { messageAssociation: { associationType: tipo || 10, parentMessageKey: padre ? { id: padre } : undefined } },
                                         associatedChildMessage: { message: foto(pie) } });
  const vecina = (id, min) => ({ id: 5, mensaje_id: id, tipo: 'captura', estado: 'visto', autor_rol: 'cliente', fecha_mensaje: new Date(new Date(ABIERTO).getTime() - (min || 0) * 60000).toISOString(), datos: entender('', { mensaje: foto(PIE) }).datos });
  const va = (mensaje, id, recientes, mas) => correr('', Object.assign({ modo: 'real', extra: { mensaje, id }, recientes }, mas || {}));
  const alBanco = l => l.flatMap(p => p.envios).filter(e => DEST_DE(e.jid) === 'GUAYAQUIL').length;
  const repes = l => l.flatMap(p => p.envios).filter(e => /MISMO código/.test(e.texto || '')).length;
  // la copia ya no se guarda, asi que la normal no la encuentra en "Retiros Recientes"
  const hija = va(copia(PIE, 'HD1'), 'HD1B', [vecina('HD1')]);
  const hd = [va(foto(PIE), 'HD1', hija.fila ? [vecina('HD1B')] : []), hija];
  chk(alBanco(hd) === 1 && repes(hd) === 0, 'foto HD con el RST en el pie: UN solo RST al banco y ningún aviso de repetido', '-> ' + alBanco(hd) + ' / ' + repes(hd));
  chk(!hija.fila && !va(copia(PIE, 'HD1', 'HD_IMAGE_DUAL_UPLOAD'), 'HD1C', []).fila, 'la copia HD no se registra (con el tipo en número o en texto)');
  const normal = [va(foto(PIE), 'N1', [])];
  chk(alBanco(normal) === 1 && repes(normal) === 0, 'foto normal con el RST en el pie: se publica igual que siempre');
  const PAGO = { tipo: 'comprobante', monto: 50, moneda: 'USD', banco: 'Banco Guayaquil' };
  const pago = [va(foto(''), 'P1', [], { foto: PAGO, destinos: DESTINOS.concat([CAPT]) }), va(copia('', 'P1'), 'P1B', [], { foto: PAGO, destinos: DESTINOS.concat([CAPT]) })];
  chk(pago.flatMap(p => p.envios).filter(e => e.jid === CAPT.grupo_jid).length === 1, 'foto HD de un pago: va UNA sola vez a Captures USDT', '-> ' + JSON.stringify(pago.map(p => p.envios.map(e => e.etapa))));
  const album = ['A1', 'A2', 'A3'].map(id => entender('', { id, mensaje: Object.assign({ messageContextInfo: { messageAssociation: { associationType: 1, parentMessageKey: { id: 'ALBUM' } } } }, foto('')) }));
  chk(album.every(f => f && f.tipo === 'captura'), 'las 3 fotos de un álbum siguen entrando');
  chk(!!entender('', { mensaje: copia(PIE, null) }), 'una copia que no dice cuál es su foto normal sigue entrando (no se pierde)');
  const otra = [va(foto(PIE), 'N2', [vecina('N1', 2)])];
  chk(alBanco(otra) === 0 && repes(otra) === 1, 'un RST repetido de verdad (otro mensaje, mismo código) sigue avisando');
}
console.log('');
console.log(fallos ? ('FALLARON ' + fallos) : 'TODO OK');
process.exit(fallos ? 1 : 0);
