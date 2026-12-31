// Prueba de "DETAL A GRUPOS DE PAIS" (17/12, Kelvin): "el capture o pago va al mismo grupo transferir depo y el pedido o
// datos si van a grupo pais correspondiente". Las reglas viven en detal_paises.js (el build las mete en los workflows).
//
// Prueba, sobre los JSON ya generados:
//   1) de que pais es cada cuenta (el mismo lector del mayor) y cuando hay que preguntar
//   2) la pregunta al cliente y como se entiende su respuesta
//   3) el texto para el grupo del pais (nombre, datos, $ y monto en moneda local con la tasa del detal)
//   4) "Revisar Operacion": si el pais no es seguro pregunta, y con el "si" del cliente aprueba
//   5) "Separar Cuentas" (publicar): cada cuenta a su grupo; si algo falta, a transferir como siempre
//   6) el bot principal: en un grupo de pais, la foto o el "verificar" citando una cuenta del detal es del detal
//
// Todos los datos son INVENTADOS: el repositorio es publico.
// Correr con:  node test_detal_paises.mjs

import { readFileSync } from 'fs';
import { calcularConversion } from './src/motor.js';

const leer = f => JSON.parse(readFileSync(f, 'utf8').replace(/^﻿/, ''));
const wfIa = leer('workflow_ia_atencion.json');
const wfPub = leer('workflow_operacion_publicar.json');
const wfBot = leer('workflow_bot_whatsapp_v12.json');
const code = (wf, n) => wf.nodes.find(x => x.name === n).parameters.jsCode;
const SALTO = String.fromCharCode(10);
const L = (...xs) => xs.join(SALTO);

let fallos = 0;
const chk = (ok, etiqueta, detalle) => {
  if (!ok) fallos++;
  console.log('  ' + (ok ? 'OK   ' : 'FALLO') + ' ' + etiqueta.padEnd(78) + ' ' + (detalle || ''));
};

// Las reglas, sacadas de lo que se despliega (Separar Cuentas de publicar, con el motor)
const sep = code(wfPub, 'Separar Cuentas');
const a = sep.indexOf('const DESTINO_DETAL = (function(){');
const D = new Function(sep.slice(a, sep.indexOf('})();', a) + 5) + SALTO + 'return DESTINO_DETAL;')();

// Tasas INVENTADAS (no son las de la hoja)
const PAISES = [
  { nombre: 'Ecuador', codigo: 'EC', tasaProveedorEnvio: 1, margenEnvio: 0, tasaProveedorRecibo: 1, margenRecibo: 0 },
  { nombre: 'Colombia', codigo: 'COP', tasaProveedorEnvio: 4000, margenEnvio: 5, tasaProveedorRecibo: 4000, margenRecibo: 5 },
  { nombre: 'Perú', codigo: 'PEN', tasaProveedorEnvio: 3.7, margenEnvio: 5, tasaProveedorRecibo: 3.7, margenRecibo: 5 },
  { nombre: 'México', codigo: 'MXN', tasaProveedorEnvio: 18, margenEnvio: 5, tasaProveedorRecibo: 18, margenRecibo: 5 }
];
const GRUPOS = [
  { tipo: 'destino', nombre: 'COLOMBIA 🇨🇴', grupo_jid: '120000000000000001@g.us', activo: true },
  { tipo: 'destino', nombre: 'PERÚ', grupo_jid: '120000000000000002@g.us', activo: true },
  { tipo: 'destino', nombre: 'MEXICO', grupo_jid: '120000000000000003@g.us', activo: true },
  { tipo: 'destino', nombre: 'VENEZUELA', grupo_jid: '120000000000000004@g.us', activo: true },
  { tipo: 'cliente', nombre: 'Chile Cliente PEDIDOS JK', grupo_jid: '120000000000000005@g.us', activo: true }
];

console.log('=== 1) De que pais es cada cuenta ===');
{
  const d = (bloque, msg) => D.decidirCuenta(bloque, msg || '', '');
  const nequi = d(L('Nequi', '3000000000', 'Luz Prueba', '50$'));
  chk(nequi.pais === 'Colombia' && nequi.seguro && nequi.grupo === 'colombia', 'Nequi: Colombia, al grupo COLOMBIA', '-> ' + JSON.stringify(nequi));
  const yape = d(L('Yape 900000000', 'Rosa Prueba', '$25'));
  chk(yape.pais === 'Perú' && yape.grupo === 'peru', 'Yape: Peru', '-> ' + yape.pais);
  const bnc = d(L('Banco Nacional de Credito', '0191-0000-00-0000012345 (Corriente)', 'Ana Prueba', 'Ci 11111111', '$60'));
  chk(bnc.pais === 'Venezuela' && bnc.grupo === '' && !bnc.preguntar, '"Banco Nacional de Credito": Venezuela (NO Argentina), a transferir sin preguntar', '-> ' + JSON.stringify(bnc));
  const pm = d('Pago móvil 04140000000 V12345678 Ana Prueba 200$');
  chk(pm.grupo === '' && !pm.preguntar, 'pago movil: transferir, sin preguntar', '-> ' + JSON.stringify(pm));
  const cop = d(L('0102 1234567 04120000000', '100.000 cop'));
  chk(cop.pais === 'Venezuela' && cop.grupo === '', 'cuenta de Venezuela con el monto en "cop" (lo que deposito): sigue siendo Venezuela', '-> ' + cop.pais);
  const pich = d(L('Pichincha ahorro', '2200000001', 'C.I: 0900000001', 'Juan Prueba', '$40'));
  chk(pich.grupo === '' && !pich.preguntar, 'cuenta de Ecuador: transferir, sin preguntar', '-> ' + JSON.stringify(pich));
  const cbu = d(L('Banco Nacion', 'CBU 0110000000000000000001', 'Juan Prueba', '$40'));
  chk(cbu.pais === 'Argentina' && cbu.grupo === 'argentina', 'CBU de Banco Nacion: Argentina', '-> ' + cbu.pais);
  const bbva = d(L('BBVA', '0011-0000-0000000001', 'Luis Prueba', '$30'));
  chk(!bbva.seguro && bbva.preguntar, 'BBVA con 18 digitos y nada mas: NO es seguro (puede ser Peru, Mexico...): pregunta', '-> ' + JSON.stringify(bbva));
  const clabe = d(L('CLABE 012000000000000001', 'Pedro Prueba', '$30'));
  chk(clabe.pais === 'México' && clabe.seguro, 'con "CLABE": Mexico seguro', '-> ' + clabe.pais);
  const nada = d(L('Juan Prueba', 'cuenta 12345678', '$30'));
  chk(nada.preguntar && !nada.opciones.length, 'sin ninguna pista: pregunta a que pais', '-> ' + JSON.stringify(nada));
  const conMsg = d(L('Juan Prueba', 'cuenta 12345678', '$30'), 'para colombia porfa');
  chk(conMsg.pais === 'Colombia' && conMsg.seguro, 'si el mensaje dice "para colombia": Colombia', '-> ' + conMsg.pais);
  const conf = D.decidirCuenta(L('BBVA', '0011-0000-0000000001', 'Luis Prueba', '$30'), '', 'Perú');
  chk(conf.pais === 'Perú' && conf.grupo === 'peru' && conf.por, 'lo que confirmo el cliente manda', '-> ' + JSON.stringify(conf));
}

console.log('');
console.log('=== 2) La pregunta y la respuesta del cliente ===');
{
  chk(D.preguntaPais(['México'], false, false) === '¿Ese envío es para México? 🙏', 'una opcion', '-> ' + D.preguntaPais(['México'], false, false));
  chk(D.preguntaPais(['Perú', 'México'], false, false) === '¿Ese envío es para Perú o para México? 🙏', 'dos opciones');
  chk(/^¿A qué país va ese envío\?/.test(D.preguntaPais([], false, false)), 'sin opciones: a que pais');
  chk(/Por favor nómbralo/.test(D.preguntaPais(['México'], false, true)), 'despues de un "no": que lo nombre');
  chk(/^¿Esos envíos/.test(D.preguntaPais(['Perú', 'México'], true, false)), 'varias cuentas: en plural');
  const r = (t, o) => JSON.stringify(D.respuestaPais(t, o));
  chk(r('si', ['México']) === '{"pais":"México"}', '"si" a una opcion: ese pais', '-> ' + r('si', ['México']));
  chk(r('Sí señor', ['México']) === '{"pais":"México"}', '"Sí señor": ese pais');
  chk(r('si', ['Perú', 'México']) === '{"duda":true}', '"si" a dos opciones: sigue la duda');
  chk(r('no, es para peru', ['México']) === '{"pais":"Perú"}', '"no, es para peru": Peru', '-> ' + r('no, es para peru', ['México']));
  chk(r('no', ['México']) === '{"no":true}', '"no": no');
  chk(r('Colombiano', []) === '{"pais":"Colombia"}', '"Colombiano": Colombia');
  chk(D.respuestaPais('cuanto esta la tasa hoy?', ['México']) === null, 'una pregunta: no es respuesta');
}

console.log('');
console.log('=== 3) El texto para el grupo del pais ===');
{
  const t = D.textoParaPais({ nombre: 'Luz Prueba', bloque: L('Nequi', '3000000000', 'Luz Prueba'), monto: 50, vip: false, pais: 'Colombia', paises: PAISES, origen: 'Ecuador' });
  const esperado = Math.round(calcularConversion(PAISES[0], PAISES[1], 50, PAISES, 'detal'));
  const fmt = String(esperado).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  chk(t.texto === L('LUZ PRUEBA', '', 'Nequi', '3000000000', 'Luz Prueba', '50$', fmt + ' pesos'), 'NOMBRE, renglon vacio, datos, 50$ y los pesos con la tasa del detal', '-> ' + JSON.stringify(t.texto));
  const suyo = D.textoParaPais({ nombre: 'Luz Prueba', bloque: L('Nequi', '3000000000', 'Luz Prueba', '200.000 pesos'), monto: 50, pais: 'Colombia', paises: PAISES, origen: 'Ecuador' });
  chk(suyo.texto && suyo.texto.split(SALTO).filter(x => /pesos/.test(x)).length === 1 && /200\.000 pesos/.test(suyo.texto), 'si el cliente ya escribio los pesos: queda el suyo (no se calcula otro)', '-> ' + JSON.stringify(suyo.texto));
  const zelle = D.textoParaPais({ nombre: 'Luz Prueba', bloque: L('Nequi', '3000000000'), monto: 50, pais: 'Colombia', paises: PAISES, origen: '' });
  chk(!!zelle.error, 'deposito que no es en dolares de Ecuador y sin pesos escritos: no se inventa (va a transferir)', '-> ' + JSON.stringify(zelle));
  const pen = D.textoParaPais({ nombre: 'Rosa', bloque: 'Yape 900000000', monto: 25, pais: 'Perú', paises: PAISES, origen: 'Ecuador' });
  chk(/^\d+(,\d\d)? soles$/.test(pen.texto.split(SALTO).pop()), 'Peru: en soles (con decimales si hace falta)', '-> ' + pen.texto.split(SALTO).pop());
  chk(D.origenDelDeposito([{ banco: 'Pichincha' }], 'USD') === 'Ecuador' && D.origenDelDeposito([{ banco: 'Zelle' }], 'USD') === ''
      && D.origenDelDeposito([{ banco: 'Bancolombia' }], 'COP') === '', 'solo se calcula desde un deposito en dolares en Ecuador');
}

// ---------- Arnes de "Revisar Operacion" (igual que test_operacion.mjs) ----------
const NUESTRAS = [{ Pais: 'Ecuador', Metodo: 'Pichincha', Datos: '*CUENTA AUTORIZADA USD*\n\n1) 2200000001\n*Pichincha ahorro*\nC.I: 0900000001\n*Titular Empresa*' }];
let reloj = Date.parse('2026-11-20T22:00:00Z');   // 5:00 pm en Ecuador: abierto
function revisar(mensajes, op) {
  const real = Date.now; Date.now = () => reloj;
  try {
    const $ = (n) => {
      if (n === 'Code in JavaScript') return { first: () => ({ json: { cuentas: NUESTRAS, sessionId: 'chat', modo: 'detal' } }) };
      if (n === 'Cuando lo Llama el Bot' || n === 'Combinar') return { first: () => ({ json: { mensajes } }) };
      if (n === 'Redis Leer Operacion') return { first: () => ({ json: { operacion: op ? JSON.stringify(op) : null } }) };
      throw new Error('nodo inesperado: ' + n);
    };
    const r = new Function('$', code(wfIa, 'Revisar Operacion'))($)[0].json;
    r.op = JSON.parse(r.operacionNueva);
    return r;
  } finally { Date.now = real; }
}
const captura = (monto, ref) => '[El cliente envio un COMPROBANTE de pago. Datos leidos: Monto: $' + monto + ', Banco: Pichincha, Fecha: 20/11/2026, Referencia: ' + ref + ']';

console.log('');
console.log('=== 4) Revisar Operacion: pregunta el pais si no es seguro ===');
let aprobada = null;
{
  const r1 = revisar([{ id: 'F1', texto: captura('30.00', '90001') }, { id: 'C1', texto: L('BBVA', '0011-0000-0000000001', 'Luis Prueba', '$30') }], null);
  chk(r1.estadoOperacion === 'confirmar_pais', 'captura + cuenta BBVA dudosa: confirmar_pais (todavia NO se pasa)', '-> ' + r1.estadoOperacion);
  chk(/¿Ese envío es para México\? 🙏/.test(r1.notaIA), 'y el agente le pregunta "¿Ese envío es para México?"', '-> ' + r1.notaIA.slice(0, 140));
  chk(r1.textoAprobar === '' && r1.op.paisPregunta && r1.op.cuenta && r1.op.capturas.length === 1, 'guarda la operacion y la pregunta');
  const r2 = revisar([{ id: 'X1', texto: 'a que hora cierran?' }], r1.op);
  chk(r2.estadoOperacion === 'confirmar_pais' && /México/.test(r2.notaIA), 'si pregunta otra cosa: se le contesta y se le vuelve a preguntar', '-> ' + r2.estadoOperacion);
  const no = revisar([{ id: 'X2', texto: 'no' }], r1.op);
  chk(no.estadoOperacion === 'confirmar_pais' && /nómbralo/.test(no.notaIA), '"no": le pide que nombre el pais', '-> ' + no.notaIA.slice(0, 120));
  const peru = revisar([{ id: 'X3', texto: 'es para Peru' }], no.op);
  chk(peru.estadoOperacion === 'completo' && peru.paisConfirmado === 'Perú', '"es para Peru": COMPLETO, pais Peru', '-> ' + peru.estadoOperacion + ' ' + peru.paisConfirmado);
  const si = revisar([{ id: 'X4', texto: 'si' }], r1.op);
  chk(si.estadoOperacion === 'completo' && si.paisConfirmado === 'México', '"si": COMPLETO, pais Mexico', '-> ' + si.estadoOperacion + ' ' + si.paisConfirmado);
  chk(si.mensajesAprobar.some(m => m.id === 'C1'), 'y pasa la cuenta de antes');
  aprobada = peru;
  const clara = revisar([{ id: 'F2', texto: captura('50.00', '90002') }, { id: 'C2', texto: L('Nequi', '3000000000', 'Luz Prueba', '50$') }], null);
  chk(clara.estadoOperacion === 'completo' && clara.paisConfirmado === '', 'cuenta clara (Nequi): COMPLETO sin preguntar', '-> ' + clara.estadoOperacion);
  const ve = revisar([{ id: 'F3', texto: captura('60.00', '90003') }, { id: 'C3', texto: L('Banco Nacional de Credito', '0191-0000-00-0000012345', 'Ana Prueba', 'Ci 11111111', '$60') }], null);
  chk(ve.estadoOperacion === 'completo', 'cuenta de Venezuela: COMPLETO sin preguntar (como siempre)', '-> ' + ve.estadoOperacion);
}

// ---------- Arnes de "Separar Cuentas" (publicar) ----------
function separar(ro, extra, grupos) {
  const payload = Object.assign({ nombreMostrar: 'Luz Prueba', idCuenta: '', datosCuenta: '', modoTarifa: 'detal', monedaDeposito: 'USD',
                                  paises: PAISES }, extra, { mensajesAprobar: ro.mensajesAprobar, registro: ro.registro, paisConfirmado: ro.paisConfirmado });
  const $ = (n) => {
    if (n === 'Cuando lo Llama el Bot') return { first: () => ({ json: payload }), item: { json: payload } };
    if (n === 'Leer Grupos de Pais') { if (!grupos) throw new Error('Node "Leer Grupos de Pais" not executed'); return { all: () => grupos.map(json => ({ json })) }; }
    return { item: { json: {} }, first: () => ({ json: {} }) };
  };
  return new Function('$', code(wfPub, 'Separar Cuentas'))($);
}

console.log('');
console.log('=== 5) Separar Cuentas: cada cuenta a su grupo ===');
{
  const ro = revisar([{ id: 'F5', texto: captura('80.00', '90005') },
                      { id: 'C5', texto: L('Nequi', '3000000000', 'Luz Prueba', '50$') + SALTO + SALTO + L('Banco Nacional de Credito', '0191-0000-00-0000012345', 'Ana Prueba', 'Ci 11111111', '30$') }], null);
  chk(ro.estadoOperacion === 'completo', '(la operacion de prueba esta completa)', '-> ' + ro.estadoOperacion);
  const out = separar(ro, {}, GRUPOS);
  const js = out.map(i => i.json);
  const col = js.find(c => c.pais === 'Colombia'), ve = js.find(c => c.pais === 'Venezuela');
  chk(js.length === 2, 'dos cuentas', '-> ' + js.length);
  chk(col && col.grupo === '120000000000000001@g.us' && /^🟡 BS NUEVO · DETAL \(NO ANOTAR EN MAYOR\)\nCliente: [^\n]+\n\nNequi/.test(col.cuenta) && / pesos$/.test(col.cuenta),
      'la de Colombia: al grupo COLOMBIA, con el letrero, el nombre y los pesos', '-> ' + JSON.stringify(col && col.cuenta));
  chk(ve && ve.grupo === '' && /^Luz Prueba - \$30/.test(ve.cuenta), 'la de Venezuela: a transferir, igual que siempre', '-> ' + JSON.stringify(ve && ve.cuenta.split(SALTO)[0]));
  chk(out.every(i => i.pairedItem && i.pairedItem.item === 0), 'cada salida enlazada a la publicacion (pairedItem 0)');
  const sinGrupos = separar(ro, {}, null).map(i => i.json);
  chk(sinGrupos.every(c => c.grupo === ''), 'si no se pudieron leer los grupos: todas a transferir', '-> ' + sinGrupos.map(c => c.grupo));
  const sinCol = separar(ro, {}, GRUPOS.filter(g => !/COLOMBIA/.test(g.nombre))).map(i => i.json);
  const c2 = sinCol.find(c => c.pais === 'Colombia');
  chk(c2.grupo === '' && /no encontré el grupo COLOMBIA/.test(c2.notaPais), 'si falta el grupo COLOMBIA: a transferir, y lo anota', '-> ' + c2.notaPais);
  const zelle = separar(ro, { monedaDeposito: 'USD' }, GRUPOS);
  // (la captura de esta prueba es de Pichincha: con Zelle no se calcula)
  const roZ = revisar([{ id: 'F6', texto: '[El cliente envio un COMPROBANTE de pago. Datos leidos: Monto: $50.00, Banco: Zelle, Fecha: 20/11/2026, Referencia: 90006]' },
                       { id: 'C6', texto: L('Nequi', '3000000000', 'Luz Prueba', '50$') }], null);
  const z = separar(roZ, {}, GRUPOS).map(i => i.json)[0];
  chk(zelle.length === 2 && z.grupo === '' && /dólares en Ecuador/.test(z.notaPais), 'pago por Zelle sin pesos escritos: a transferir (no se inventa la tasa)', '-> ' + (z && z.notaPais));
  const conf = separar(aprobada, {}, GRUPOS).map(i => i.json)[0];
  chk(conf.pais === 'Perú' && conf.grupo === '120000000000000002@g.us', 'la que confirmo el cliente ("es para Peru"): al grupo PERÚ', '-> ' + conf.pais + ' ' + conf.grupo);
  chk(!/120000000000000005/.test(JSON.stringify(js)), 'nunca a un grupo de CLIENTE del mayor');
}

// ---------- Arnes de "Solo Estos Numeros" (bot principal) ----------
const GRUPO_COL = '120000000000000001@g.us';
const GRUPO_CLIENTE = '120000000000000005@g.us';
function filtrar({ jid, mensaje, contextInfo, pubDetal, fromMe = false }) {
  const data = { key: { remoteJid: jid, fromMe, id: 'A5ABCDEF0123', participant: '123@lid' }, pushName: 'Operadora',
                 message: mensaje, messageTimestamp: Math.floor(Date.now() / 1000) };
  if (contextInfo) data.contextInfo = contextInfo;
  const items = [{ json: { body: { data } } }];
  const t = { 'Clientes Detal Permitidos': [{ whatsapp: '593990000050', nombre: 'Cliente Detal' }], 'Perfiles Detal App': [],
              'Redis Leer Pausa': [{}], 'Redis Leer Aviso': [{}], 'Grupos Mayor': GRUPOS };
  if (pubDetal !== undefined) t['Redis Leer Publicacion Detal'] = [pubDetal ? { pubDetal } : {}];
  const $ = (n) => {
    if (n === 'Webhook Evolution API') return { all: () => items, first: () => items[0] };
    const v = t[n]; if (v === undefined) throw new Error('Node "' + n + '" not executed');
    const its = v.map(json => ({ json }));
    return { all: () => its, first: () => its[0] };
  };
  const js = code(wfBot, 'Solo Estos Numeros').replace(/const MODO_SOLO_CLIENTES = .*;/, 'const MODO_SOLO_CLIENTES = true;');
  return new Function('$input', '$', js)({ all: () => [{ json: {} }] }, $).map(i => i.json);
}

console.log('');
console.log('=== 6) Bot principal: en el grupo del pais, lo que cita una cuenta del detal es del detal ===');
{
  const PUB = JSON.stringify({ jid: '593990000060@s.whatsapp.net', nombre: 'Luz Prueba', idCuenta: 'C5', grupo: GRUPO_COL });
  const foto = filtrar({ jid: GRUPO_COL, mensaje: { imageMessage: { caption: '', contextInfo: { stanzaId: '3EB0PUB1' } } }, pubDetal: PUB });
  chk(foto.length === 1 && foto[0].accionPausa === 'entregar' && foto[0].stanzaId === '3EB0PUB1' && foto[0].jidGrupo === GRUPO_COL,
      'la foto citando la cuenta del detal: ENTREGAR al cliente (no al mayor)', '-> ' + JSON.stringify(foto.map(x => x.accionPausa)));
  const ver = filtrar({ jid: GRUPO_COL, mensaje: { extendedTextMessage: { text: 'Verificar datos' } }, pubDetal: PUB,
                        contextInfo: { stanzaId: '3EB0PUB1', quotedMessage: { conversation: L('LUZ PRUEBA', '', 'Nequi', '3000000000') } } });
  chk(ver.length === 1 && ver[0].accionPausa === 'verificar' && ver[0].jidGrupo === GRUPO_COL, '"Verificar datos" citandola: VERIFICAR (y se sabe de que grupo)', '-> ' + JSON.stringify(ver.map(x => x.accionPausa)));
  const punto = filtrar({ jid: GRUPO_COL, mensaje: { extendedTextMessage: { text: '.' } }, contextInfo: { stanzaId: '3EB0PUB1' }, pubDetal: PUB });
  chk(punto.length === 1 && punto[0].accionPausa === 'entregar', 'un "." citandola: entregar (con la foto recordada)', '-> ' + JSON.stringify(punto.map(x => x.accionPausa)));
  const sinPub = filtrar({ jid: GRUPO_COL, mensaje: { imageMessage: { caption: '', contextInfo: { stanzaId: 'OTRO1' } } }, pubDetal: '' });
  chk(sinPub.length === 1 && sinPub[0].accionPausa === 'mayor', 'la foto citando algo que NO es del detal: al mayor, como siempre', '-> ' + JSON.stringify(sinPub.map(x => x.accionPausa)));
  const largo = filtrar({ jid: GRUPO_COL, mensaje: { extendedTextMessage: { text: 'esa cuenta la hago en un rato, esperen' } }, contextInfo: { stanzaId: '3EB0PUB1' }, pubDetal: PUB });
  chk(largo.length === 1 && largo[0].accionPausa === 'mayor', 'un comentario largo citandola: al mayor (no dispara nada del detal)', '-> ' + JSON.stringify(largo.map(x => x.accionPausa)));
  const suelto = filtrar({ jid: GRUPO_COL, mensaje: { imageMessage: { caption: '' } }, pubDetal: '' });
  chk(suelto.length === 2 && suelto[0].accionPausa === 'mayor' && suelto[1].accionPausa === 'recordarFoto' && !!suelto[1].idFoto
      && suelto[1].jidGrupo === GRUPO_COL, 'una foto suelta en el grupo del pais: al mayor Y ademas se recuerda', '-> ' + JSON.stringify(suelto.map(x => x.accionPausa)));
  chk(suelto[1].claveFoto === punto[0].claveFoto, 'con la misma clave que lee despues el "."', '-> ' + suelto[1].claveFoto);
  chk(punto[0].grupoDePais === true && punto[0].textoCita === '.', 'el "." lleva que es un grupo de pais y lo que escribio');
  const sueltoCliente = filtrar({ jid: GRUPO_CLIENTE, mensaje: { imageMessage: { caption: '' } }, pubDetal: '' });
  chk(sueltoCliente.length === 1 && sueltoCliente[0].accionPausa === 'mayor', 'una foto suelta en un grupo de CLIENTE del mayor: solo al mayor');
  const sinNodo = filtrar({ jid: GRUPO_COL, mensaje: { imageMessage: { caption: '', contextInfo: { stanzaId: '3EB0PUB1' } } } });
  chk(sinNodo.length === 1 && sinNodo[0].accionPausa === 'mayor', 'si el nodo de Redis no corrio: al mayor (no se rompe)');
  const cliente = filtrar({ jid: GRUPO_CLIENTE, mensaje: { imageMessage: { caption: '', contextInfo: { stanzaId: '3EB0PUB1' } } }, pubDetal: PUB });
  chk(cliente.length === 1 && cliente[0].accionPausa === 'mayor', 'en un grupo de CLIENTE del mayor: siempre al mayor', '-> ' + JSON.stringify(cliente.map(x => x.accionPausa)));
  const sale = (n) => (((wfBot.connections[n] || {}).main || [])[0] || []).map(c => c.node).join();
  chk(sale('Redis Leer Publicacion Detal') === 'Solo Estos Numeros', 'el nodo de Redis va justo antes de "Solo Estos Numeros"');
  const rn = wfBot.nodes.find(x => x.name === 'Redis Leer Publicacion Detal');
  chk(rn && rn.executeOnce && rn.alwaysOutputData && rn.onError === 'continueRegularOutput' && /'grupoMsg:'/.test(rn.parameters.key) && rn.credentials,
      'lee grupoMsg:<citado> una vez, sin romper si falla, con credencial');
}

console.log('=== Bancolombia mal escrito y Banco de Loja (21/12) ===');
{
  const d = b => D.decidirCuenta(b, '', '');
  const m = d(L('Bancalombia ahorros', '123 4567 89 01', 'Luz Prueba', '50$'));
  chk(m.pais === 'Colombia' && m.grupo === 'colombia', '"Bancalombia" con la cuenta en pedazos: al grupo COLOMBIA', '-> ' + JSON.stringify(m));
  const l = d(L('Banco de Loja', 'Cuenta ahorro 2900000001', 'Luz Prueba', '50$'));
  chk(l.pais === 'Ecuador', 'Banco de Loja: Ecuador', '-> ' + JSON.stringify(l));
}

console.log('');
console.log(fallos ? ('FALLARON ' + fallos) : 'TODO OK');
process.exit(fallos ? 1 : 0);
