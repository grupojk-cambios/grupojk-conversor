// Prueba de "AVISOS: PASAR CUENTAS Y TASAS" (pedido de Kelvin, 16/12).
//
//   En "Notificaciones Clientes" cualquiera del grupo pide SIN citar: "cuenta Ecuador", "tasas mayor"... (texto o audio)
//   y el bot contesta ahi mismo con los datos de la hoja (workflow "Avisos: pasar cuentas y tasas").
//
//   1) El bot principal (Solo Estos Numeros): a quien le pasa el pedido.
//   2) "Entender Pedido": que es un pedido y que no (si no es claro, se calla).
//   3) "Armar Respuesta": la cuenta del dia (rotacion, DETAL/MAYOR, fin de semana) y las tasas IGUALES a la Pizarra de la app.
//   4) El cableado y que las piezas copiadas sean las mismas que usan el bot del detal y la app.
//
// Todos los datos son INVENTADOS (el repo es publico): cuentas 000-xxx, titulares "Prueba".
//
// Uso:  node test_avisos_cuentas.mjs
import { readFileSync } from 'fs';
import * as app from './src/constants.js';

const leer = f => JSON.parse(readFileSync(f, 'utf8').replace(/^﻿/, ''));
const wf = leer('workflow_avisos_cuentas.json');
const wfBot = leer('workflow_bot_whatsapp_v12.json');
const nodo = (w, n) => w.nodes.find(x => x.name === n);
const AsyncFunction = Object.getPrototypeOf(async function(){}).constructor;

let fallos = 0;
const chk = (ok, etiqueta, detalle) => {
  if (!ok) fallos++;
  console.log('  ' + (ok ? 'OK   ' : 'FALLO') + ' ' + etiqueta.padEnd(78) + ' ' + (ok ? '' : (detalle || '')));
};
const AVISOS = '120363413942097019@g.us';
const GCLI = '120363000000000001@g.us';

const hacer$ = tablas => n => {
  if (!(n in tablas)) throw new Error('Node "' + n + '" not executed');
  const its = tablas[n].map(json => ({ json }));
  return { all: () => its, first: () => its[0], item: its[0] };
};
// un reloj fijo (para la rotacion del dia y el fin de semana)
const reloj = ms => class extends Date {
  constructor(...a){ if (a.length) super(...a); else super(ms); }
  static now(){ return ms; }
};
const correr = async (codigo, { entrada = {}, tablas = {}, ahora = Date.now(), memoria = {} } = {}) => {
  const out = await new AsyncFunction('$input', '$', '$getWorkflowStaticData', 'Date', codigo)(
    { first: () => ({ json: entrada }), all: () => [{ json: entrada }] }, hacer$(tablas), () => memoria, reloj(ahora));
  return (out || []).map(i => i.json);
};

console.log('=== 1) El bot principal: a quien le pasa "Avisos: pasar cuentas y tasas" ===');
{
  const code = nodo(wfBot, 'Solo Estos Numeros').parameters.jsCode;
  const codeOn = code.replace('const CUENTAS_AVISOS = false;', 'const CUENTAS_AVISOS = true;');
  chk(codeOn.includes('const CUENTAS_AVISOS = true;'), 'el bloque de cuentas y tasas existe en Solo Estos Numeros');
  const permitidos = Array.from({ length: 12 }, (_, i) => '5939900005' + String(10 + i));
  function filtrar({ jid = AVISOS, fromMe = true, id = 'KELVIN01', message = { conversation: 'cuenta Ecuador' }, contextInfo = null } = {}) {
    const data = { key: { remoteJid: jid, fromMe, id }, pushName: 'Equipo', messageTimestamp: Math.floor(Date.now() / 1000), message };
    if (contextInfo) data.contextInfo = contextInfo;
    const items = [{ json: { body: { data } } }];
    const t$ = hacer$({ 'Clientes Detal Permitidos': permitidos.map(w => ({ whatsapp: w })), 'Perfiles Detal App': [],
      'Redis Leer Pausa': [{}], 'Redis Leer Aviso': [{}], 'Grupos Mayor': [], 'Redis Leer Registro': [{}],
      'Redis Leer Registro Aviso': [{}], 'Redis Leer Aviso Mayor': [{}] });
    const $ = n => n === 'Webhook Evolution API' ? { all: () => items, first: () => items[0] } : t$(n);
    return new Function('$input', '$', codeOn)({ all: () => [{ json: {} }] }, $).map(i => i.json);
  }
  const k = filtrar();
  chk(k.length === 1 && k[0].accionPausa === 'cuentas' && k[0].texto === 'cuenta Ecuador' && k[0].msgId === 'KELVIN01' && k[0].jid === AVISOS && k[0].audio === false,
      'Kelvin escribe "cuenta Ecuador" sin citar -> "cuentas"', JSON.stringify(k));
  const eq = filtrar({ fromMe: false, id: 'OPER01', message: { extendedTextMessage: { text: 'Tasas mayor' } } });
  chk(eq[0] && eq[0].accionPausa === 'cuentas' && eq[0].quien === 'equipo', 'alguien del equipo (no Kelvin) pide "Tasas mayor" -> "cuentas"', JSON.stringify(eq));
  const au = filtrar({ message: { audioMessage: { seconds: 4 } } });
  chk(au[0] && au[0].accionPausa === 'cuentas' && au[0].audio === true, 'un audio sin citar -> "cuentas" con audio (el workflow lo transcribe)', JSON.stringify(au));
  chk(!filtrar({ id: '3EB0ABCDEF', message: { conversation: 'cuenta Ecuador' } }).some(x => x.accionPausa === 'cuentas'), 'lo que manda el propio bot (3EB0) -> nada (no se contesta solo)');
  chk(!filtrar({ id: '3EB0ABCDEF', message: { audioMessage: { seconds: 4 } } }).some(x => x.accionPausa === 'cuentas'), '   ...ni un audio del bot');
  chk(!filtrar({ jid: GCLI }).some(x => x.accionPausa === 'cuentas'), 'en OTRO grupo -> nada');
  chk(!filtrar({ jid: '593990000511@s.whatsapp.net', fromMe: false }).some(x => x.accionPausa === 'cuentas'), 'por privado -> nada (sigue el detal de siempre)');
  chk(!filtrar({ message: { conversation: 'ya le pase el comprobante al cliente' } }).some(x => x.accionPausa === 'cuentas'), 'un texto sin "cuenta" ni "tasa" -> nada (ni se llama al workflow)');
  chk(!filtrar({ message: { conversation: 'cuenta ' + 'x'.repeat(300) } }).some(x => x.accionPausa === 'cuentas'), 'un texto de mas de 300 letras -> nada');
  const larga = filtrar({ message: { conversation: 'si te doy pesos colombianos para que me caigan 300$ aquí en Mérida q cantidad hay q darte en cop' } });
  chk(larga[0] && larga[0].accionPausa === 'cuentas', 'una cotizacion larga sin "tasa" (pesos colombianos, Mérida, cop) -> "cuentas" (17/12)', JSON.stringify(larga));
  chk(!filtrar({ message: { conversation: 'mañana hablamos con el cliente nuevo' } }).some(x => x.accionPausa === 'cuentas'), '   ...una charla sin nada de eso -> nada');
  const cit = filtrar({ message: { extendedTextMessage: { text: 'cuenta Ecuador' } }, contextInfo: { stanzaId: 'AVISO9', quotedMessage: { conversation: 'algo' } } });
  chk(!cit.some(x => x.accionPausa === 'cuentas'), 'citando un mensaje -> no es un pedido (eso es aprender o la entrega)', JSON.stringify(cit));
  const apagado = new Function('$input', '$', code.replace('const CUENTAS_AVISOS = true;', 'const CUENTAS_AVISOS = false;'));
  chk(typeof apagado === 'function', 'con el interruptor apagado el codigo sigue armando');
}

console.log('');
console.log('=== 2) "Entender Pedido": que es un pedido y que no ===');
{
  const code = nodo(wf, 'Entender Pedido').parameters.jsCode;
  const ent = async (texto, audio = false) => (await correr(code, { entrada: { texto, audio, msgId: 'M1', jid: AVISOS } }))[0] || null;
  const casos = [
    ['cuenta Ecuador', { pedido: 'cuenta', paises: ['ecuador'], modo: '' }],
    ['Pásame la cuenta de Perú por favor', { pedido: 'cuenta', paises: ['peru'], modo: '' }],
    ['cuenta ecuador mayor', { pedido: 'cuenta', paises: ['ecuador'], modo: 'mayor' }],
    ['Cuenta Colombia detal?', { pedido: 'cuenta', paises: ['colombia'], modo: 'detal' }],
    ['cuenta Ecuador para depositar', { pedido: 'cuenta', paises: ['ecuador'], modo: '' }],
    ['cuentas ecuador y peru', { pedido: 'cuenta', paises: ['ecuador', 'peru'], modo: '' }],
    ['pizarra mayor', { pedido: 'pizarra', paises: [], modo: 'mayor' }],
    ['Pizarra detal', { pedido: 'pizarra', paises: [], modo: 'detal' }],
    ['todas las tasas mayor', { pedido: 'pizarra', paises: [], modo: 'mayor' }],
    ['tasa Colombia mayor', { pedido: 'tasa_par', paises: ['colombia'], modo: 'mayor' }],
    ['pizarra mayor y detal', { pedido: 'pizarra', paises: [], modo: 'ambos' }],
    ['100$ Ecuador a Colombia', { pedido: 'cotizar', paises: ['ecuador', 'colombia'], modo: '' }],
    ['200$ de Colombia a Ecuador mayor', { pedido: 'cotizar', paises: ['colombia', 'ecuador'], modo: 'mayor' }],
  ];
  for (const [t, esp] of casos){
    const r = await ent(t);
    chk(!!r && r.pedido === esp.pedido && JSON.stringify(r.paises) === JSON.stringify(esp.paises) && r.modo === esp.modo && r.msgId === 'M1',
        '"' + t + '" -> ' + esp.pedido + ' ' + esp.paises.join('+') + ' ' + esp.modo, JSON.stringify(r));
  }
  const p1 = await ent('tasas');
  chk(p1 && p1.pedido === 'preguntar' && /qué país a qué país/.test(p1.pregunta), '"tasas" (sin pais) -> pregunta "¿De qué país a qué país?" (no suelta toda la pizarra)', JSON.stringify(p1));
  const p1m = await ent('tasas mayor');
  chk(p1m && p1m.pedido === 'preguntar' && /qué país a qué país/.test(p1m.pregunta), '"tasas mayor" (sin pais) -> pregunta pais (no suelta toda la pizarra)', JSON.stringify(p1m));
  const p2 = await ent('cuenta?');
  chk(p2 && p2.pedido === 'preguntar' && /De qué país/.test(p2.pregunta), '"cuenta?" (sin pais) -> pregunta "¿De qué país?"', JSON.stringify(p2));
  // Seguimiento con memoria: pregunta "tasas" -> contesta "Ecuador a Colombia" -> contesta "500$"
  const memSeg = {};
  const s1 = (await correr(code, { entrada: { texto: 'tasas', msgId: 'S1', jid: AVISOS }, memoria: memSeg }))[0];
  const s2 = (await correr(code, { entrada: { texto: 'Ecuador a Colombia', msgId: 'S2', jid: AVISOS }, memoria: memSeg }))[0];
  const s3 = (await correr(code, { entrada: { texto: '500$', msgId: 'S3', jid: AVISOS }, memoria: memSeg }))[0];
  chk(s1 && s1.pedido === 'preguntar' && s2 && s2.pedido === 'tasa_par' && JSON.stringify(s2.paises) === '["ecuador","colombia"]'
      && s3 && s3.pedido === 'cotizar' && s3.monto === 500 && JSON.stringify(s3.paises) === '["ecuador","colombia"]',
      'seguimiento conversacional: "tasas" -> "Ecuador a Colombia" -> "500$"', JSON.stringify([s1 && s1.pedido, s2 && s2.pedido, s3 && [s3.pedido, s3.monto]]));
  for (const t of ['la cuenta de Ecuador está mala', 'ten en cuenta eso', 'subió la tasa de Colombia', 'cuenta y tasas', 'hola',
                   'el cliente pidió la cuenta de Ecuador y ya le pagó', 'esa cuenta ya no la usen', 'tasas mayor no sirven']){
    chk(!(await ent(t)), '"' + t + '" -> se calla (no es un pedido)');
  }
  chk((await ent('Hola bot, pásame la cuenta de Ecuador para un cliente que va a depositar', true) || {}).pedido === 'cuenta', 'audio: "Hola bot, pásame la cuenta de Ecuador para un cliente..." -> cuenta');
  chk((await ent('Pásame la pizarra del mayor, por favor.', true) || {}).modo === 'mayor', 'audio: "Pásame la pizarra del mayor, por favor." -> pizarra mayor');
  chk(!(await ent('Oye, recuérdame mañana revisar las cuentas de los clientes que deben', true)), 'audio que no es un pedido -> se calla');
  chk(!(await ent('', true)), 'audio que no se pudo transcribir (vacio) -> se calla');

  // Frases largas, como se le escribe a un cliente (17/12: Kelvin pidio una cotizacion larga y el bot se callo)
  const larga = await ent('Dame tasa al mayor \n\nSi te doy pesos colombianos para que me caigan 300$ aquí en Mérida q cantidad hay q darte en cop');
  chk(larga && larga.pedido === 'cotizar' && JSON.stringify(larga.paises) === '["colombia","venezuela"]' && larga.modo === 'mayor' && larga.monto === 300
      && larga.inversa === true && larga.montoUsd === true && larga.ciudad === 'merida',
      '"Dame tasa al mayor... pesos colombianos para que me caigan 300$ en Mérida..." -> cotiza Colombia -> Venezuela (lo que llega)', JSON.stringify(larga));
  const bs = await ent('cuanto son 200 mil pesos colombianos en bs');
  chk(bs && bs.pedido === 'cotizar' && JSON.stringify(bs.paises) === '["colombia","venezuela"]' && bs.monto === 200000 && bs.inversa === false && bs.montoUsd === false,
      '"cuanto son 200 mil pesos colombianos en bs" -> cotiza al derecho Colombia -> Venezuela', JSON.stringify(bs));
  const rec = await ent('cuanto reciben si mando 100$ de Ecuador a Colombia');
  chk(rec && rec.pedido === 'cotizar' && rec.inversa === false && rec.monto === 100, '"cuanto reciben si mando 100$..." -> al derecho (el monto es lo que se envia)', JSON.stringify(rec));
  const soles = await ent('tasa en soles mayor');
  chk(soles && soles.pedido === 'tasa_par' && JSON.stringify(soles.paises) === '["peru"]' && soles.modo === 'mayor', '"tasa en soles mayor" -> tasa Perú mayor', JSON.stringify(soles));
  const ef = await ent('para que reciban 200 dolares en efectivo en Caracas cuanto hay que darte desde Ecuador');
  chk(ef && ef.pedido === 'cotizar' && ef.efectivo === true && ef.inversa === true && ef.ciudad === 'caracas', '"para que reciban 200 dolares en efectivo en Caracas..." -> efectivo, inversa, Caracas', JSON.stringify(ef));
  for (const t of ['el de Mérida mandó 100$', 'la tasa de hoy está buenísima, el cliente de Mérida quedó contento con los 300$ que le llegaron ayer en la tarde',
                   'mañana el cliente colombiano manda la plata para Valencia']){
    chk(!(await ent(t)), '"' + t.slice(0, 60) + '" -> se calla (comentario, no pedido)');
  }
}

console.log('');
console.log('=== 3) "Armar Respuesta": cuentas del dia ===');
const CSV_C = [
  'Pais,Metodo,Disponible,Datos,Notas,Tipo',
  'Ecuador,Pichincha Ahorro,SI,"*CUENTA AUTORIZADA USD*\nBanco Pichincha\nAhorro 000-111\nTitular Prueba Uno",,MAYOR',
  'Ecuador,Guayaquil Ahorro,SI,"*CUENTA AUTORIZADA USD*\nBanco Guayaquil\nAhorro 000-222\nTitular Prueba Dos",,MAYOR',
  'Ecuador,Coop Inventada Ahorro,SI,"*CUENTA AUTORIZADA USD*\nCoop Inventada\nAhorro 000-333\nTitular Prueba Tres",,MAYOR',
  'Ecuador,Austro Ahorro,No,"*CUENTA AUTORIZADA USD*\nBanco Austro\nAhorro 000-444",,MAYOR',
  'Ecuador,4 bancos Variadas,SI,"*Cuentas autorizadas para ECUADOR*\nBanco A 000-555\nTitular Prueba Cuatro",,Detal',
  'Perú ,Scotiabank,si,"🏦 *Scotiabank* 🏦\nCuenta 000-666\nTitular Prueba Cinco",,AMBOS',
  'Colombia,Bancolombia,si,"*CUENTA AUTORIZADA COP*\nAhorros 000-777",,AMBOS',
  'Colombia,Nequi,NO,"*CUENTA AUTORIZADA COLOMBIA*\nNequi 000-888",,AMBOS',
].join('\n');
const CSV_T = [
  'Pais,Tasa Envio,Margen Envio,Tasa Recibo,Margen Recibo,Factor EUR,ISO Bandera,Código Banco,Nombre Moneda,Margen Envio Mayor,Margen Recibo Mayor,Ciudades,Proveedor,Monto Minimo,Margen Envío VIP,Comisión VIP,Margen Mayor X RST,Margen Mayor 1000',
  'Ecuador,1,0,1,0,,ec,USD,Dólar,,,,,20,,,,',
  'Colombia,4000,3,3800,3,,co,COP,Peso Colombiano,2,2,,,20,2.5,1,1.5,1',
  'Venezuela,300,4,290,4,,ve,VES,Bolívar,3,3,,,20,,,2.5,2',
  'Perú,3.6,5,3.4,5,,pe,PEN,Sol,4,4,,,20,,,,',
  'Chile,950,6,900,6,,cl,CLP,Peso Chileno,5,5,,,20,,,,',
  'Europa,0.9,5,0.85,5,1,eu,EUR,Euro,4,4,,,20,,,,',
  'Zelle,1,3,1,3,,us,USD,Dólar,2,2,,,20,,,,',
  'USDT,1,2,1,2,,,USDT,USDT,1,1,,,20,,,1.5,1',
  'Merida-Efectivo Venezuela,1,5,1,5,,ve,USD,Dólar,4,4,Merida,,20,,,,',
  'República Dominicana,58,6,56,6,,do,DOP,Peso Dominicano,5,5,,,20,,,,',
].join('\n');
const MIE = Date.UTC(2026, 11, 16, 20), JUE = Date.UTC(2026, 11, 17, 20), SAB = Date.UTC(2026, 11, 19, 20), DOM = Date.UTC(2026, 11, 20, 20);
const armar = nodo(wf, 'Armar Respuesta').parameters.jsCode;
const resp = (pedido, opc = {}) => correr(armar, Object.assign({ tablas: {
  'Entender Pedido': [Object.assign({ msgId: 'M1', jid: AVISOS, texto: 'x', audio: false }, pedido)],
  'Consultar Tasas': [{ data: opc.csvT !== undefined ? opc.csvT : CSV_T }], 'Consultar Cuentas': [{ data: opc.csvC !== undefined ? opc.csvC : CSV_C }] } }, opc));
{
  const r = await resp({ pedido: 'cuenta', paises: ['ecuador'], modo: '' }, { ahora: MIE });
  chk(r.length === 2 && /^🏷️ \*DETAL\*/.test(r[0].texto) && /^🏷️ \*MAYOR\*/.test(r[1].texto), '"cuenta Ecuador": detal y mayor son distintas -> 2 mensajes (DETAL y MAYOR)', JSON.stringify(r.map(x => x.texto.slice(0, 30))));
  chk(r[0] && r[0].texto.includes('000-555') && r[0].texto.includes('*CUENTA AUTORIZADA*\n_Válida solo hoy, miércoles 16 de diciembre_'), '   ...la de DETAL con el encabezado y la fecha de hoy, como se la da el bot al cliente', r[0] && r[0].texto);
  chk(r[1] && /000-(111|222|333)/.test(r[1].texto) && !r[1].texto.includes('000-444') && r[1].texto.includes('_Válida solo hoy, miércoles 16 de diciembre_'), '   ...la de MAYOR es una de las disponibles (nunca la que dice "No")', r[1] && r[1].texto);
  chk(r.every(x => x.msgId === 'M1' && x.jid === AVISOS), '   ...las dos citan el pedido en avisos');
  const r2 = await resp({ pedido: 'cuenta', paises: ['ecuador'], modo: '' }, { ahora: JUE });
  chk(r2[1] && r2[1].texto !== r[1].texto, '   ...al dia siguiente la de MAYOR rota (como con los clientes)');
  const sab = await resp({ pedido: 'cuenta', paises: ['ecuador'], modo: 'mayor' }, { ahora: SAB });
  chk(sab.length === 1 && /000-(111|222)/.test(sab[0].texto) && !sab[0].texto.startsWith('🏷️'), 'sabado "cuenta Ecuador mayor": solo Guayaquil o Pichincha, 1 mensaje limpio', JSON.stringify(sab));
  const dom = await resp({ pedido: 'cuenta', paises: ['ecuador'], modo: 'mayor' }, { ahora: DOM });
  chk(dom[0] && sab[0] && dom[0].texto.replace(/_Válida[^_]*_/, '') === sab[0].texto.replace(/_Válida[^_]*_/, ''), '   ...el domingo la misma del sabado');
  const sinFinde = CSV_C.split('\n').filter(l => !/Pichincha|Guayaquil/.test(l)).join('\n');
  const nada = await resp({ pedido: 'cuenta', paises: ['ecuador'], modo: 'mayor' }, { ahora: SAB, csvC: sinFinde });
  chk(nada.length === 1 && /fin de semana/.test(nada[0].texto) && !/000-/.test(nada[0].texto), '   ...sin Guayaquil ni Pichincha disponibles: lo dice y NO da otra', JSON.stringify(nada));
  const det = await resp({ pedido: 'cuenta', paises: ['ecuador'], modo: 'detal' }, { ahora: SAB });
  chk(det.length === 1 && det[0].texto.includes('000-555'), '"cuenta Ecuador detal" -> solo la de detal (la regla del finde es solo del mayor)', JSON.stringify(det));
  const pe = await resp({ pedido: 'cuenta', paises: ['peru'], modo: '' }, { ahora: MIE });
  chk(pe.length === 1 && pe[0].texto.includes('000-666') && !pe[0].texto.startsWith('🏷️'), '"cuenta Perú": la misma para detal y mayor -> 1 mensaje sin etiqueta', JSON.stringify(pe));
  const co = await resp({ pedido: 'cuenta', paises: ['colombia'], modo: 'mayor' }, { ahora: MIE });
  chk(co.length === 1 && co[0].texto.includes('000-777') && !co[0].texto.includes('000-888'), '"cuenta Colombia mayor": la disponible (Nequi dice NO)', JSON.stringify(co));
  const mx = await resp({ pedido: 'cuenta', paises: ['mexico'], modo: '' }, { ahora: MIE });
  chk(mx.length === 1 && /No hay cuenta de Mexico/.test(mx[0].texto), '"cuenta México" (no esta en la hoja) -> "No hay cuenta", no inventa', JSON.stringify(mx));
  const dos = await resp({ pedido: 'cuenta', paises: ['ecuador', 'peru'], modo: 'mayor' }, { ahora: MIE });
  chk(dos.length === 2 && /000-(111|222|333)/.test(dos[0].texto) && dos[1].texto.includes('000-666'), '"cuentas Ecuador y Perú mayor" -> las dos', JSON.stringify(dos.map(x => x.texto.slice(0, 40))));
  const caida = await resp({ pedido: 'cuenta', paises: ['ecuador'], modo: '' }, { ahora: MIE, csvC: '<html>error</html>' });
  chk(caida.length === 1 && /No pude leer la hoja de cuentas/.test(caida[0].texto), 'Google no contesta y no hay copia -> lo dice (no inventa)', JSON.stringify(caida));
  const mem = { csvCuentas: CSV_C, csvCuentasTs: MIE - 3600000 };
  const copia = await resp({ pedido: 'cuenta', paises: ['peru'], modo: '' }, { ahora: MIE, csvC: '', memoria: mem });
  chk(copia.length === 2 && copia[0].texto.includes('000-666') && /última copia buena/.test(copia[1].texto), '   ...con una copia buena de hace 1 h: la usa y avisa al final', JSON.stringify(copia.map(x => x.texto.slice(0, 40))));
  // (23/12) la columna "País activo" de la hoja
  const csvA = CSV_T.split('\n').map((l, i) => l + ',' + (i ? ({ Chile: 'No', Colombia: 'Solo envío' }[l.split(',')[0]] || '') : 'País activo')).join('\n');
  const monA = p => correr(armar, { ahora: MIE, tablas: { 'Entender Pedido': [Object.assign({ msgId: 'M1', jid: AVISOS, texto: 'x', audio: false }, p)], 'Consultar Tasas': [{ data: csvA }], 'Consultar Cuentas': [{ data: CSV_C }], 'Redis Leer Monedas': [{ monedas: null }], 'Pedidos de Moneda': [{}] } });
  const choca = await monA({ pedido: 'moneda', dicho: [{ id: 'Chile', e: 'si', max: null }] });
  chk(choca.length === 1 && JSON.stringify(choca[0].cambios) === JSON.stringify([{ id: 'Chile', pais: 'Chile', columna: 'País activo', activo: '', valor: 'Si' }]), '"hay Chile" con Chile en No en la hoja: la cambia a Si', JSON.stringify(choca));
  const veA = await monA({ pedido: 'moneda_ver' });
  chk(/Activos:\* .*Perú[\s\S]*Solo envío:\* Colombia\n🔴 \*Apagados:\* Chile/.test(veA[0].texto), '"¿qué moneda hay?": recuerda lo fijo de la hoja', JSON.stringify(veA));
  const piA = await resp({ pedido: 'pizarra', paises: [], modo: 'detal' }, { ahora: MIE, csvT: csvA });
  chk(!/Chile/.test(piA[0].texto) && /Colombia.*📥 \*N\/A\*/.test(piA[0].texto) && /Perú/.test(piA[0].texto), 'la pizarra: Chile no sale y Colombia sale sin recibo', JSON.stringify(piA));
  const coA = await resp({ pedido: 'cotizar', paises: ['ecuador', 'chile'], monto: 100, modo: 'detal' }, { ahora: MIE, csvT: csvA });
  chk(/CLP/.test(coA[0].texto) && /⚠️ En la hoja, hoy no se envía a Chile/.test(coA[0].texto), 'cotizar Chile en el grupo: da el número con el aviso', JSON.stringify(coA));
  const preg = await resp({ pedido: 'preguntar', pregunta: '¿Mayor o detal?', audio: true, texto: 'pasame las tasas' });
  chk(preg.length === 1 && /^🎤 Entendí: "pasame las tasas"\n¿Mayor o detal\?/.test(preg[0].texto), 'una pregunta por audio -> "🎤 Entendí: ..." + la pregunta', JSON.stringify(preg));
}

console.log('');
console.log('=== 3b) "Armar Respuesta": tasas = la Pizarra Global de la app ===');
{
  // la verdad: el codigo REAL de la app (src/constants.js + la pizarra de src/GeneradorEstados.jsx)
  const mem = {};
  globalThis.localStorage = { getItem: k => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); } };
  globalThis.fetch = async () => ({ ok: true, text: async () => CSV_T });
  await app.sincronizarGoogleSheets();
  const todos = app.cargarPaises().filter(p => p.tasaProveedor > 0 || p.tasaProveedorEnvio > 0 || p.id === 9);
  const jsx = readFileSync('src/GeneradorEstados.jsx', 'utf8').replace(/\r\n/g, '\n');
  const ini = jsx.indexOf('  const generarTextoPizarra = () => {'), fin = jsx.indexOf('\n  };\n', ini);
  const ft = readFileSync('src/formatearTasa.js', 'utf8').replace(/\r\n/g, '\n'), iniF = ft.indexOf('const formatearTasa = (valor) => {'), finF = ft.indexOf('\n}\n', iniF);
  const formatearTasa = new Function('formatearMonto', ft.slice(iniF, finF + 2) + '\nreturn formatearTasa;')(app.formatearMonto);
  const nombres = ['isCajaDolar', 'calcularTasaEnvio', 'calcularTasaRecibo', 'tieneTasaVIP', 'obtenerComisionVIP', 'calcularTasaEnvioVIP', 'tieneTasaMayorRST',
                   'tieneTasaMayorVolumen', 'calcularTasaEnvioMayorRST', 'calcularTasaEnvioMayorVolumen', 'obtenerTasasProcesadas', 'calcularConversionInversa', 'seEnvia', 'seRecibe'];
  const pizarraApp = modo => new Function('todosPaises', 'modoCalculo', 'formatearTasa', ...nombres, jsx.slice(ini, fin + 5) + '\nreturn generarTextoPizarra();')(
    todos, modo, formatearTasa, ...nombres.map(n => app[n]));
  const sinFecha = t => t.split('\n').filter(l => !l.startsWith('📅')).join('\n');
  for (const modo of ['mayor', 'detal']){
    const r = await resp({ pedido: 'pizarra', paises: [], modo }, { ahora: MIE });
    const esperado = pizarraApp(modo);
    chk(r.length === 1 && sinFecha(r[0].texto) === sinFecha(esperado), '"pizarra ' + modo + '" -> IGUAL a la Pizarra Global de la app (' + modo + ')',
        r[0] ? '\n--- bot ---\n' + r[0].texto + '\n--- app ---\n' + esperado : '(nada)');
    chk(r[0] && r[0].texto.includes('📅 *Fecha:* 16/12/2026'), '   ...con la fecha de hoy en Ecuador', r[0] && r[0].texto.split('\n')[1]);
  }
  const tarde = await resp({ pedido: 'pizarra', paises: [], modo: 'detal' }, { ahora: Date.UTC(2026, 11, 17, 3) });   // 10 pm del 16 en Ecuador
  chk(tarde[0] && tarde[0].texto.includes('16/12/2026'), '   ...a las 10 pm de Ecuador sigue siendo el 16 (el servidor ya va por el 17)', tarde[0] && tarde[0].texto.split('\n')[1]);
  const m = await resp({ pedido: 'pizarra', paises: [], modo: 'mayor' }, { ahora: MIE });
  chk(m[0] && /Colombia \(COP\)\* ➔ 🏦 \*[\d.,]+\* \(x Cuenta\) \| ⚡ \*RST [\d.,]+\* \| 🚀 \*\$1,000\+ [\d.,]+\*/.test(m[0].texto), '   ...mayor: Colombia con x Cuenta, RST y $1,000+', m[0] && m[0].texto);
  chk(m[0] && !/Zelle|USDT|Efectivo|Ecuador \(/.test(m[0].texto), '   ...sin las cajas de dolares (Zelle, USDT, efectivo, Ecuador), como la app');
  // Tasa puntual (par de paises) sin soltar pizarra completa
  const co = await resp({ pedido: 'tasa_par', paises: ['colombia'], modo: 'mayor' }, { ahora: MIE });
  chk(co.length === 1 && co[0].texto.includes('Ecuador ➔ Colombia') && co[0].texto.includes('MAYOR:') && !co[0].texto.includes('PIZARRA GLOBAL'),
      '"tasa Colombia mayor" -> solo la tasa puntual de Ecuador -> Colombia (sin pizarra completa)', JSON.stringify(co));
  // Cotizacion directa con monto (exacto igual que el motor de la app)
  const ecApp = todos.find(x => x.nombre === 'Ecuador'), coApp = todos.find(x => x.nombre === 'Colombia');
  const recApp = app.calcularConversion(ecApp, coApp, 100, todos, 'detal');
  const cot = await resp({ pedido: 'cotizar', paises: ['ecuador', 'colombia'], modo: '', monto: 100, inversa: false }, { ahora: MIE });
  chk(cot.length === 1 && cot[0].texto.includes('Ecuador ➔ Colombia') && cot[0].texto.includes('Envías: *100.00 USD*') && cot[0].texto.includes(app.formatearMonto(recApp, 'COP') + ' COP') && cot[0].texto.includes('En MAYOR reciben:'),
      '"100$ Ecuador a Colombia" -> cotiza exacto igual que la app (+ linea de referencia en MAYOR)', JSON.stringify(cot));
  // Cotizacion inversa ("para que reciban 500000 pesos")
  const envApp = app.calcularConversionInversa(ecApp, coApp, 500000, todos, 'mayor');
  const cotInv = await resp({ pedido: 'cotizar', paises: ['ecuador', 'colombia'], modo: 'mayor', monto: 500000, inversa: true }, { ahora: MIE });
  chk(cotInv.length === 1 && cotInv[0].texto.includes('Para recibir:') && cotInv[0].texto.includes(app.formatearMonto(envApp, 'USD') + ' USD'),
      'cotizacion inversa en MAYOR -> calcula exacto cuanto enviar', JSON.stringify(cotInv));
  // Venezuela en EFECTIVO: "para que me caigan 300$ en Mérida" desde Colombia (17/12)
  const evApp = todos.find(x => x.nombre === 'Merida-Efectivo Venezuela'), veApp = todos.find(x => x.nombre === 'Venezuela');
  const envEf = app.calcularConversionInversa(coApp, evApp, 300, todos, 'mayor');
  const cotEf = await resp({ pedido: 'cotizar', paises: ['colombia', 'venezuela'], modo: 'mayor', monto: 300, inversa: true, montoUsd: true, ciudad: 'merida' }, { ahora: MIE });
  chk(cotEf.length === 1 && cotEf[0].texto.includes('Colombia ➔ Merida-Efectivo Venezuela') && cotEf[0].texto.includes('Para recibir: *300.00 USD*')
      && cotEf[0].texto.includes('Debes enviar: *' + app.formatearMonto(envEf, 'COP') + ' COP*'),
      '"...me caigan 300$ en Mérida" desde Colombia -> efectivo Mérida, cuántos COP (igual que la app)', JSON.stringify(cotEf));
  chk(cotEf[0] && /Tasa: 1 USD = [\d.,]+ COP/.test(cotEf[0].texto), '   ...la tasa al derecho de leer: 1 USD = X COP', cotEf[0] && cotEf[0].texto);
  const recVe = app.calcularConversion(ecApp, veApp, 100, todos, 'detal');
  const cotVe = await resp({ pedido: 'cotizar', paises: ['ecuador', 'venezuela'], modo: '', monto: 100, inversa: false, montoUsd: true }, { ahora: MIE });
  chk(cotVe.length === 1 && cotVe[0].texto.includes('Ecuador ➔ Venezuela*') && cotVe[0].texto.includes(app.formatearMonto(recVe, 'VES') + ' VES') && !/Efectivo/.test(cotVe[0].texto),
      '"100$ Ecuador a Venezuela" -> bolívares (los $ son de Ecuador, no es efectivo)', JSON.stringify(cotVe));
  const parEf = await resp({ pedido: 'tasa_par', paises: ['venezuela'], modo: 'mayor', efectivo: true }, { ahora: MIE });
  chk(parEf.length === 1 && parEf[0].texto.includes('Ecuador ➔ Merida-Efectivo Venezuela'), '"tasa Venezuela efectivo mayor" -> la fila de efectivo', JSON.stringify(parEf));
  const am = await resp({ pedido: 'pizarra', paises: [], modo: 'ambos' }, { ahora: MIE });
  chk(am.length === 2 && /^🏷️ \*MAYOR\*/.test(am[0].texto) && /^🏷️ \*DETAL\*/.test(am[1].texto), '"pizarra mayor y detal" -> 2 mensajes con su etiqueta');
  const caida = await resp({ pedido: 'pizarra', paises: [], modo: 'mayor' }, { ahora: MIE, csvT: '' });
  chk(caida.length === 1 && /No pude leer la hoja de tasas/.test(caida[0].texto), 'Google no contesta y no hay copia -> lo dice (NUNCA las tasas de ejemplo de la app)', JSON.stringify(caida));
  const vieja = await resp({ pedido: 'pizarra', paises: [], modo: 'mayor' }, { ahora: MIE, csvT: '', memoria: { csvTasas: CSV_T, csvTasasTs: MIE - 4 * 3600000 } });
  chk(/No pude leer/.test((vieja[0] || {}).texto || ''), '   ...una copia de hace 4 h ya no vale (las tasas cambian)');
  const buena = await resp({ pedido: 'pizarra', paises: [], modo: 'mayor' }, { ahora: MIE, csvT: '', memoria: { csvTasas: CSV_T, csvTasasTs: MIE - 3600000 } });
  chk(buena.length === 2 && buena[0].texto.includes('PIZARRA GLOBAL') && /última copia buena/.test(buena[1].texto), '   ...una de hace 1 h sí, y avisa');
}

console.log('');
console.log('=== 4) Cableado y piezas copiadas ===');
{
  const c = wf.connections;
  const sig = n => ((c[n] || {}).main || []).map(s => (s || []).map(x => x.node));
  chk(JSON.stringify(sig('¿Es Audio?')) === JSON.stringify([['Descargar Audio'], ['Entender Pedido']]), '¿Es Audio? -> si: Descargar Audio / no: Entender Pedido');
  chk(sig('Poner Texto del Audio')[0][0] === 'Entender Pedido' && sig('Entender Pedido')[0][0] === '¿Es Pregunta?' && sig('¿Es Pregunta?')[1][0] === 'Consultar Tasas' && sig('Consultar Tasas')[0][0] === 'Consultar Cuentas'
      && sig('Consultar Cuentas')[0][0] === 'Redis Leer Monedas' && sig('Redis Leer Monedas')[0][0] === 'Redis Leer Turno Cuentas' && sig('Redis Leer Turno Cuentas')[0][0] === 'Redis Leer Cuenta de Ayer' && sig('Redis Leer Cuenta de Ayer')[0][0] === 'Pedidos de Moneda' && sig('Pedidos de Moneda')[0][0] === 'Historial de Tasas' && sig('Historial de Tasas')[0][0] === 'Armar Respuesta' && sig('Armar Respuesta')[0][0] === '¿Es Moneda?'
      && sig('¿Es Moneda?')[0][0] === '¿Cambia la Hoja?' && sig('¿Cambia la Hoja?')[0][0] === 'Leer Filas de la Hoja' && sig('Leer Filas de la Hoja')[0][0] === 'Filas de la Hoja' && sig('¿Cambia la Hoja?')[1][0] === 'Redis Guardar Monedas' && sig('Filas de la Hoja')[0][0] === 'Cambiar País Activo' && sig('Cambiar País Activo')[0][0] === 'Leer Hoja de Tasas' && sig('Leer Hoja de Tasas')[0][0] === 'Revisar Hoja' && sig('Revisar Hoja')[0][0] === 'Redis Guardar Monedas' && sig('¿Es Moneda?')[1][0] === '¿Es Imagen?' && sig('¿Es Imagen?')[1][0] === 'Mensajes a Enviar' && sig('Redis Guardar Monedas')[0][0] === 'Confirmar Moneda' && sig('Confirmar Moneda')[0][0] === 'Mensajes a Enviar' && sig('Mensajes a Enviar')[0][0] === 'Responder en Avisos' && sig('Fallo la Cita?')[0][0] === 'Responder sin Cita',
      'la cadena completa hasta Responder en Avisos / sin Cita');
  const resp1 = nodo(wf, 'Responder en Avisos');
  chk(resp1.parameters.options.batching.batch.batchSize === 1, 'los mensajes salen de a uno y en orden (DETAL antes que MAYOR)');
  chk(/quoted: \{ key: \{ id: \$json\.msgId/.test(resp1.parameters.jsonBody), '   ...citando el pedido');
  const ia = readFileSync('build_ia_atencion.ps1', 'utf8').replace(/\r\n/g, '\n');
  const bloque = ia.slice(ia.indexOf('// ===== CUENTAS con ROTACION DIARIA'), ia.indexOf('// ===== PERFIL DEL CLIENTE')).replace('__CIERRES_JK__', () => readFileSync('cierres_jk.js', 'utf8').replace(/\r/g, '').trimEnd());
  chk(bloque.length > 2000 && armar.includes(bloque), 'la cuenta del dia usa EL MISMO bloque que el bot del detal (build_ia_atencion.ps1)');
  const iaVivo = leer('workflow_ia_atencion.json').nodes.map(n => (n.parameters && n.parameters.jsCode) || '').join('\n').replace(/\r/g, '');
  chk(iaVivo.includes(bloque), '   ...y es el que esta en workflow_ia_atencion.json');
  const jsx = readFileSync('src/GeneradorEstados.jsx', 'utf8').replace(/\r\n/g, '\n');
  const piz = jsx.slice(jsx.indexOf('  const generarTextoPizarra = () => {'), jsx.indexOf('\n  };\n', jsx.indexOf('  const generarTextoPizarra = () => {')));
  const pizEc = piz.replace("toLocaleDateString('es-ES', { day", "toLocaleDateString('es-ES', { timeZone: 'America/Guayaquil', day");
  chk(pizEc !== piz && armar.includes(pizEc), 'las tasas usan LA MISMA pizarra de la app (solo cambia la hora de la fecha)');
  chk(!/__[A-Z_]{4,}__/.test(JSON.stringify(wf)), 'no quedo ningun marcador __X__ sin reemplazar');
  chk(!/\b\d{9,}\b/.test(JSON.stringify(wf).replace(/120363413942097019|120363415347753453|593961230380-1601657528|2PACX-[\w-]+|908170655/g, '')), 'el workflow no trae numeros largos (cuentas, telefonos)');
  chk(wf.nodes.every(n => n.type !== 'n8n-nodes-base.httpRequest' || !n.credentials || n.credentials.httpHeaderAuth), 'Evolution con su credencial (sin llaves en el codigo)');
}

console.log('');
console.log('=== 5) Preguntas libres: horario y todo Cambios JK (21/12) ===');
{
  const ahora = Date.parse('2026-12-21T19:30:00-05:00');       // lunes, ya cerrados
  const code = nodo(wf, 'Entender Pedido').parameters.jsCode;
  const ent = async (texto, extra = {}, memoria = {}) => (await correr(code, { entrada: Object.assign({ texto, msgId: 'P1', jid: AVISOS }, extra), ahora, memoria }))[0] || null;

  // --- horario: por codigo, sin IA ---
  const h = await ent('horario navideño');
  chk(h && h.pedido === 'preguntar' && /HORARIO NAVIDEÑO/.test(h.pregunta) && /jueves 24 de diciembre: de 9:00 am a 4:00 pm/.test(h.pregunta) && /viernes 25 de diciembre: CERRADO/.test(h.pregunta)
      && /vuelve el lunes 4 de enero/.test(h.pregunta), '"horario navideño" -> el horario completo, con fechas especiales y cuando vuelve el habitual', JSON.stringify(h));
  for (const [t, esp] of [['abren el 24?', /^📅 \*jueves 24 de diciembre: de 9:00 am a 4:00 pm\*/], ['¿trabajamos en navidad?', /^📅 \*viernes 25 de diciembre: CERRADO/],
      ['a que hora cerramos mañana', /^📅 \*martes 22 de diciembre: de 9:00 am a 7:30 pm\*/], ['¿abren el domingo?', /^📅 \*domingo 27 de diciembre: de 10:00 am a 5:00 pm\*/], ['pásame el horario', /^🕘 Hoy lunes 21/]]){
    const r = await ent(t); chk(r && r.pedido === 'preguntar' && esp.test(r.pregunta), '"' + t + '"', JSON.stringify(r && r.pregunta));
  }

  // --- que va a la IA, con que fechas y de quien ---
  for (const [t, desde, hasta, nombres] of [['cuánto debe Juan Pérez', '2026-12-21', '2026-12-21', 'juan,perez'], ['ganancia de ayer', '2026-12-20', '2026-12-20', ''], ['¿cuánto ganamos este mes?', '2026-12-01', '2026-12-21', ''],
      ['gastos del 15 al 18 de diciembre', '2026-12-15', '2026-12-18', ''], ['resumen del mes pasado', '2026-11-01', '2026-11-30', ''], ['¿cuánto vendimos la semana pasada?', '2026-12-14', '2026-12-20', ''],
      ['cuanto hay en la cuenta de Ecuador', '2026-12-21', '2026-12-21', ''], ['¿cuánto dura un RST de Pichincha?', '2026-12-21', '2026-12-21', ''], ['deudores del mayor', '2026-12-21', '2026-12-21', '']]){
    const r = await ent(t);
    chk(r && r.pedido === 'preguntaIA' && r.rango.desde === desde && r.rango.hasta === hasta && r.nombres.join() === nombres, '"' + t + '" -> pregunta, ' + desde + ' a ' + hasta + (nombres ? ', de ' + nombres : ''), JSON.stringify(r && [r.pedido, r.rango, r.nombres]));
  }
  const largo = await ent('ventas desde enero hasta diciembre?');
  chk(largo && largo.rango.recortado && largo.rango.hasta === '2026-12-21', 'mas de 2 meses: se recorta y queda anotado', JSON.stringify(largo && largo.rango));
  const memY = { charlaJK: [{ ts: ahora - 60000, q: 'ventas de Juan', a: 'x', nombres: ['juan'], rango: { desde: '2026-12-21', hasta: '2026-12-21', dicho: true } }] };
  const y = await ent('¿y ayer?', {}, memY);
  chk(y && y.nombres.join() === 'juan' && y.rango.desde === '2026-12-20' && /ventas de Juan/.test(y.charla), '"¿y ayer?" sigue hablando de lo mismo', JSON.stringify(y && [y.nombres, y.rango]));
  for (const t of ['ya le pagué a Juan', 'ya cerré la caja', 'listo', 'ok, cuando llegue te aviso', 'pasale la cuenta a Pedro', 'el cliente ya mandó la foto', 'le pasé el horario al cliente'])
    chk(!(await ent(t)), '"' + t + '" -> se calla');

  // --- el bot principal deja pasar las preguntas, tambien citando ---
  const sol = nodo(wfBot, 'Solo Estos Numeros').parameters.jsCode, gate = readFileSync('avisos_es_pregunta.js', 'utf8').replace(/\r\n/g, '\n').trimEnd();
  chk(sol.replace(/\r/g, '').includes(gate) && code.replace(/\r/g, '').includes(gate), 'los dos workflows usan el MISMO avisos_es_pregunta.js (si falla: falta construir)');
  const pasa = (texto, ctx, fromMe = false) => {
    const items = [{ json: { body: { data: { key: { remoteJid: AVISOS, fromMe, id: 'Q1' }, messageTimestamp: Math.floor(Date.now() / 1000), message: { extendedTextMessage: { text: texto } }, contextInfo: ctx } } } }];
    const vacio = hacer$({ 'Clientes Detal Permitidos': [], 'Perfiles Detal App': [], 'Redis Leer Pausa': [{}], 'Redis Leer Aviso': [{}], 'Grupos Mayor': [], 'Redis Leer Registro': [{}], 'Redis Leer Registro Aviso': [{}], 'Redis Leer Aviso Mayor': [{}] });
    return new Function('$input', '$', sol)({ all: () => [{ json: {} }] }, n => n === 'Webhook Evolution API' ? { all: () => items, first: () => items[0] } : vacio(n)).map(i => i.json)[0] || {};
  };
  chk(pasa('horario navideño').accionPausa === 'cuentas' && pasa('¿Cuánto debe Juan Pérez?').accionPausa === 'cuentas', 'el bot principal pasa "horario navideño" y "¿Cuánto debe Juan Pérez?"');
  const cita = { stanzaId: '3EB0AAAA', quotedMessage: { conversation: 'Juan debe 10$' } };
  chk(pasa('¿y ayer?', cita).citado === 'Juan debe 10$' && pasa('¿y ayer?', cita, true).accionPausa === 'cuentas', '   ...y una pregunta citando la respuesta del bot, tambien la de Kelvin (con lo citado)');
  chk(pasa('eso era un pago', cita, true).accionPausa === 'aprender', '   ...pero lo que Kelvin le ENSEÑA citando sigue yendo a aprender');

  // --- el plan: solo lectura y sin datos sensibles ---
  const p = await ent('¿Qué hay de Juan Pérez?');
  const plan = [];
  for (const base of ['bot', 'contabilidad']) plan.push(...await correr("const BASE = '" + base + "';\n" + readFileSync('avisos_plan.js', 'utf8'), { tablas: { 'Entender Pedido': [p] } }));
  chk(plan.length > 40 && plan.every(x => /^select=k_\w+:\w+/.test(x.filtro)), 'cada consulta trae su marca k_<clave>', plan.length);
  chk(!plan.some(x => /telefono|phone|identification|account_number|cedula|datos|clave|payment_details/.test(x.filtro)), 'nunca pide telefonos, cedulas, cuentas ni claves');
  chk(wf.nodes.filter(n => n.type === 'n8n-nodes-base.supabase' && n.name !== 'Quitar la Espera').every(n => n.parameters.operation === 'getAll'), 'los nodos de Supabase solo LEEN (menos la marca de "espera moneda", 31/12)');
  const qe = wf.nodes.find(n => n.name === 'Quitar la Espera').parameters;
  chk(qe.operation === 'update' && qe.tableId === 'transacciones_detal_por_whatsapp' && /id=eq\./.test(qe.filterString) && /estado=in\.\(en_proceso,en_espera\)/.test(qe.filterString), '   ...y esa solo cambia UN pedido del detal sin pagar, por su id');

  // --- el resumen: las sumas las hace el codigo ---
  const resumen = nodo(wf, 'Armar Resumen').parameters.jsCode;
  const bot = [{ k_grupos: 'g1', nombre: 'Juan Pérez', tipo: 'cliente', activo: true, forma_pago: 'rst' }, { k_grupos: 'g2', nombre: 'Prueba Dos', tipo: 'cliente', activo: true },
    { k_saldos: 'g1', saldo_corrido: '-150.50' }, { k_saldos: 'g2', saldo_corrido: '-49.50' }, ...[['guayaquil', 'GUAYAQUIL 500$', 'pendiente'], ['guayaquil', 'GUAYAQUIL 220$', 'pendiente'], ['pichincha', 'PICHINCHA 100$', 'cobrado'], ['cobros', 'COBROS -11$ (-11$ / Monedas)', 'cobrado'], ['cobros', 'COBROS ENTREGA -7000$ (-7000$ Entregado X)', 'pendiente'], ['pichincha', 'PICHINCHA 70$', 'pendiente', '2026-12-19']]
      .flatMap(([banco, resumen, cobro, viejo], i) => (viejo ? [] : ['k_rst']).concat(cobro === 'pendiente' ? 'k_rstpend' : []).map(k => ({ [k]: 'v' + i, banco, resumen, cobro, recibido_en: (viejo || '2026-12-21') + 'T18:00:00Z', vence_en: '2026-12-23T01:00:00Z' })))];
  const conta = [{ k_mayor_cuentas: 'a1', name: 'EFECTIVO', currency: 'USD', current_balance: 100 }, { k_mayor_cuentas: 'a2', name: 'BANCO BS', currency: 'VES', current_balance: 5000 },
    { k_mayor_deudores: 'd1', client_name: 'JUAN PEREZ', current_debt: 80 }, { k_mayor_deudores: 'd2', client_name: 'OTRO', current_debt: 20 }, { k_mayor_deudores: 'd3', client_name: 'FAVOR', current_debt: -30 },
    { k_mayor_movimientos: 'm1', date: '2026-12-21', type: 'egreso', category: 'GASTOS', amount: 40, account_id: 'a2', notes: '[MON:USD|USD:40]' },
    { k_mayor_movimientos: 'm2', date: '2026-12-21', type: 'egreso', category: 'GASTOS', amount: 1000, account_id: 'a2', notes: '[MON:VES|USD:1.25]' },
    { k_mayor_movimientos: 'm3', date: '2026-12-21', type: 'egreso', category: 'DINERO APARTE', amount: 9, account_id: 'a1', notes: '' },
    { k_mayor_reportes: 'r1', date: '2026-12-20', cuadra: true, ganancia_neta: 12.5, ganancia: { neta: 12.5, regionales: 20, gastos: 7.5 } }];
  // Las filas pasan por el codigo real de "Anotar" (una consulta por vuelta). falla = claves cuya consulta da error.
  const anotar = readFileSync('avisos_anotar.js', 'utf8');
  const leer1 = (base, pr, filas, falla = []) => {
    const lista = new Function('$', "const BASE = '" + base + "';\n" + readFileSync('avisos_plan.js', 'utf8'))(hacer$({ 'Entender Pedido': [pr] }));
    return lista.map((c, i) => {
      const suyas = falla.includes(c.json.clave) || falla.includes('todas') ? [{ error: 'failed to parse order' }] : filas.filter(f => ('k_' + c.json.clave) in f);
      const its = (suyas.length ? suyas : [{}]).map(json => ({ json }));
      return new Function('$', '$input', '$runIndex', "const PLAN = 'Plan';\n" + anotar)(() => ({ all: () => lista }), { all: () => its }, i)[0].json;
    });
  };
  const res = async (pregunta, botF, contaF, falla) => { const pr = await ent(pregunta);
    const tablas = { 'Filas del Bot': leer1('bot', pr, botF, falla) }; if (contaF) tablas['Filas de Contabilidad'] = leer1('contabilidad', pr, contaF, falla);
    return (await correr(resumen, { ahora, tablas: Object.assign({ 'Entender Pedido': [pr] }, tablas) }))[0].datos; };
  const d = await res('¿Qué hay de Juan Pérez?', bot, conta);
  chk(d.includes('2 clientes deben en total 200.00$') && d.includes('Saldo corrido según el bot de Juan Pérez: DEBE 150.50$') && d.includes('JUAN PEREZ DEBE 80.00$'), 'saldo de un cliente: el del bot y el contable, cada uno con su nombre');
  chk(d.includes('2 clientes deben 100.00$; 1 con saldo a favor 30.00$; NETO por cobrar 70.00$'), 'por cobrar: deben, a favor y neto');
  chk(d.includes('GASTOS en dólares: 41.25$') && d.includes('100.00 USD; 5,000.00 VES'), 'gastos en dólares (no mezcla monedas, sin DINERO APARTE) y saldos por moneda');
  chk(/El MAYOR no tiene cierre hecho en ningún día consultado.*Último cierre: 2026-12-20: ganancia neta 12\.50\$/.test(d), 'un día sin cierre lo dice y da el último');
  const ayer = await res('ganancia de ayer', bot, conta);
  chk(/OJO: las ventas de ese día cambiaron/.test(ayer) && /GANANCIA NETA del MAYOR en los días cerrados \(1\): 12\.50\$/.test(ayer) && /El DETAL no tiene cierre hecho/.test(ayer), 'ganancia: dice de cuál es (mayor o detal) y, si corrigieron ventas después del cierre, lo avisa', ayer.slice(0, 1500));
  const sin = await res('ganancia de ayer', bot);
  chk(/todavía NO está conectado/.test(sin), 'sin la credencial de contabilidad: lo dice (no inventa)');
  const err = await res('ganancia de ayer', bot, conta, ['todas']);
  const cuerpo = err.slice(0, err.indexOf('## LA EMPRESA'));
  chk(/Ventas: NO SE PUDO LEER/.test(cuerpo) && /Cierres y ganancia neta: NO SE PUDO LEER/.test(cuerpo) && !/\d\.\d\d\$|ningún día consultado|: 0/.test(cuerpo), 'si Supabase falla: "NO SE PUDO LEER", sin un solo cero', cuerpo);
  const parte = await res('ganancia de ayer', bot, conta, ['mayor_cierres']);
  chk(/Cierres y ganancia neta: NO SE PUDO LEER/.test(parte) && !/12\.50\$/.test(parte) && /Ventas anotadas: 0/.test(parte), '   ...si falla una sola consulta, solo esa parte queda sin dato');
  // (21/12, visto en vivo) una entrega de efectivo salio como RST por cobrar: "COBROS ENTREGA -7000$"
  const cob = await res('¿Cuántos RST faltan por cobrar?', bot, conta);
  chk(/RST POR COBRAR DE HOY: 2 por 720\.00\$/.test(cob) && /TOTAL RST [^:]*: 3 RST por 820\.00\$; cobrados 1 \(100\.00\$\), pendientes 2 \(720\.00\$\)/.test(cob) && !/7,?000/.test(cob) && /Gastos anotados por los cobradores[^:]*: 1 por 11\.00\$/.test(cob), 'RST por cobrar: sin contar entregas ni gastos de los cobradores', cob.slice(0, 1500));
  chk(!/CONTABILIDAD|OPERACION|NO SE PUDO LEER/.test(cob.slice(0, cob.indexOf('## LA EMPRESA'))), '   ...y no menciona lo que no se consultó', cob.slice(0, 1500));
  chk(!/ATRASADOS|PICHINCHA 70/.test(cob), '   ...y sin los de otros dias, que nadie pidio');
  chk(/RST ATRASADOS por cobrar [^:]*: 1 por 70\.00\$/.test(await res('¿Cuántos RST vencidos faltan por cobrar?', bot, conta)), '   ...si piden los vencidos, salen aparte');
  chk(/GANANCIA APROXIMADA del MAYOR \(sin cierre\): 0\.00\$ de ventas \+ 0\.00\$ de ingresos extra - 41\.25\$ de gastos = -41\.25\$/.test(await res('ganancia de hoy', bot, conta)) && !/APROXIMADA/.test(ayer.split('## CONTABILIDAD DETAL')[0]), 'sin cierre: la ganancia aproximada resta los gastos (y con cierre no sale)');
  for (const [t, n] of [['Y cuantos rst faltan por cobrar?', 6], ['Cual es la ganancia de ayer?', 13], ['¿qué hay de Juan Pérez?', 0], ['¿cuánto debe Juan Pérez?', 6], ['cuanto falta por cobrar?', 0], ['resumen de ayer', 0], ['ganancia de ayer y deudores', 0]]){
    const e1 = await ent(t), cuantas = leer1('bot', e1, []).length + leer1('contabilidad', e1, []).length;
    chk(n ? cuantas === n : e1.claves === null && cuantas >= 42, '"' + t + '" -> ' + (n || 'todas las') + ' consultas', cuantas);
  }
  // (21/12, visto en vivo) la conversacion: "Cuales?", "Pero damenombre de quien???" y "¿en donde consultas...?"
  const RST5 = ['rst', 'rstpend', 'cobradores', 'cortes', 'entregas'], mDebe = { ts: ahora - 60000, q: 'cuanto debe zutano perencejo', a: 'x', nombres: ['zutano', 'perencejo'], claves: ['saldos'], rango: { desde: '2026-12-21', hasta: '2026-12-21', dicho: false } };
  const mRst = Object.assign({}, mDebe, { q: 'cuantos rst faltan', nombres: [], claves: RST5 }), citaRst = '*Faltan por cobrar 2 RST por 720.00$ de hoy.*';
  for (const [t, extra, charlaJK] of [['Cuales?', { citado: citaRst }, [mDebe]], ['Cuales', { citado: citaRst }, [mDebe]], ['Pero damenombre de quien???', {}, [mRst]], ['Cuantos rst faltan por cobrar?', {}, [mDebe]]]){
    const e2 = await ent(t, extra, { charlaJK });
    chk(e2 && e2.nombres.length === 0 && e2.claves && RST5.every(k => e2.claves.includes(k)), '"' + t + '"' + (extra.citado ? ' citando' : '') + ' -> los RST, sin inventar nombres', JSON.stringify(e2 && [e2.nombres, e2.claves]));
  }
  const dos = await ent('Cuales?', {}, { charlaJK: [mDebe, mRst] });
  chk(dos && dos.claves.includes('saldos') && dos.claves.includes('rst'), '   ...sin cita y con dos temas recientes: lee los dos');
  const dq = await ent('Y en donde consultas en el bot con los grupos? O en el sistema contable?');
  chk(dq && dq.nombres.length === 0 && /De dónde saca el bot/.test(await res('Y en donde consultas en el bot con los grupos? O en el sistema contable?', bot, conta)), '"¿en donde consultas?" -> va a la IA, sin nombres y con la explicacion', JSON.stringify(dq && dq.nombres));
  chk(!(await ent('Cuales')) && (await ent('rst atrasados')) && (await ent('rst atrasados')).nombres.length === 0 && !(await ent('rst 100$ pichincha')), '"Cuales" suelto se calla; "rst atrasados" se contesta; un retiro no es pregunta');
  const deb = await ent('Cuanto debe zutano perencejo?');
  chk(deb.nombres.join() === 'zutano,perencejo' && deb.claves.length === 6, '"cuanto debe X" lee solo saldos y deudas', JSON.stringify([deb.nombres, deb.claves]));
  const debR = await res('Cuanto debe Juan Pérez?', bot, conta);
  chk(/DEBE 150\.50\$/.test(debR) && /JUAN PEREZ DEBE 80\.00\$/.test(debR) && !/NO SE PUDO LEER/.test(debR), '   ...y da los dos saldos', debR.slice(0, 1200));
  const par = bot.concat({ k_rst: 'z', banco: 'guayaquil', resumen: 'Prueba Dos · GUAYAQUIL 500$', cobro: 'cobrado', recibido_en: '2026-12-21T18:00:00Z', vence_en: '2026-12-23T01:00:00Z' });
  chk(/GUAYAQUIL 500\$ \[sin cliente anotado.*PUEDE ser el mismo de Prueba Dos/.test(await res('¿Cuántos RST faltan por cobrar?', par, conta)), 'un RST sin cliente lo dice, y señala el posible repetido');
  chk(pasa('Cuales', cita, true).accionPausa === 'cuentas' && pasa('Cuales', cita).accionPausa === 'cuentas' && pasa('eso era un pago', cita, true).accionPausa === 'aprender', 'bot principal: "Cuales" citando se contesta (no va a aprender)');
  const vacio = await res('ganancia de ayer', [], []);
  chk(/Ventas anotadas: 0/.test(vacio) && !/NO SE PUDO LEER/.test(vacio), '   ...y una tabla vacia SI es cero');
  const seg = await ent('Ni mayor ni detal?', {}, { charlaJK: [{ ts: ahora - 60000, q: 'ganancia de ayer', a: 'x', nombres: [], rango: { desde: '2026-12-20', hasta: '2026-12-20', dicho: true } }] });
  chk(seg && seg.rango.desde === '2026-12-20', '"Ni mayor ni detal?" sigue hablando de ayer', JSON.stringify(seg && seg.rango));
  for (const b of ['del Bot', 'de Contabilidad']){
    const cc = wf.connections, a = n => ((cc[n] || {}).main || []).map(x => (x || []).map(q => q.node).join()).join('|');
    chk(a('Una por Una ' + b) === 'Filas ' + b + '|Datos ' + b && a('Datos ' + b) === 'Anotar ' + b && a('Anotar ' + b) === 'Una por Una ' + b && a('Plan ' + b) === 'Una por Una ' + b, 'Supabase recibe UNA consulta por vuelta (' + b + ')');
  }
  const proto = await res('¿Cuánto dura un RST de Pichincha?', []);
  chk(/Banco Pichincha\*\* \| 4 horas/.test(proto), '"¿Cuánto dura un RST de Pichincha?" -> lleva la tabla del protocolo');
  chk(proto.length < 60000 && !/\d{9,}/.test(proto.replace(/https?:\S+/g, '')), '   ...sin numeros largos');

  // --- la respuesta de la IA ---
  const armarIa = nodo(wf, 'Armar Respuesta IA').parameters.jsCode, mem = {};
  const ia = (salidaIa, memoria = {}) => correr(armarIa, { entrada: salidaIa, ahora, memoria, tablas: { 'Entender Pedido': [p] } });
  const buena = await ia({ text: '**Juan** debe 80$' }, mem);
  chk(buena[0].texto === '*Juan* debe 80$' && buena[0].msgId === 'P1' && buena[0].jid === AVISOS && mem.charlaJK.length === 1, 'la respuesta sale citando la pregunta y se recuerda');
  chk((await ia({ text: '[SILENCIO]' })).length === 0, 'charla del equipo ([SILENCIO]) -> no se manda nada');
  chk(/No pude armar la respuesta/.test((await ia({ error: 'x' }))[0].texto), 'si OpenAI falla: lo dice');
  const s = n => ((wf.connections[n] || {}).main || []).map(x => (x || []).map(q => q.node).join());
  chk(s('¿Es Pregunta?').join('|') === 'Plan del Bot|Consultar Tasas' && s('Armar Resumen')[0] === 'Responder con IA' && s('Responder con IA')[0] === 'Armar Respuesta IA' && s('Armar Respuesta IA')[0] === 'Mensajes a Enviar'
      && wf.connections['Modelo OpenAI'].ai_languageModel[0][0].node === 'Responder con IA', 'el camino de las preguntas esta completo');
}

console.log('');
console.log('=== 6) QUE MONEDA HAY HOY (21/12) ===');
{
  const ahora = Date.parse('2026-12-21T16:00:00Z');      // lunes 11:00 am
  const cE = nodo(wf, 'Entender Pedido').parameters.jsCode, cA = nodo(wf, 'Armar Respuesta').parameters.jsCode, cC = nodo(wf, 'Confirmar Moneda').parameters.jsCode;
  const ent = async (texto, o = {}) => (await correr(cE, { entrada: Object.assign({ texto, msgId: 'M1', jid: AVISOS }, o), ahora: o.ahora || ahora }))[0] || null;
  const arma = async (p, guardado) => (await correr(cA, { ahora, tablas: { 'Entender Pedido': [p], 'Redis Leer Monedas': [{ monedas: guardado || null }] } }))[0];
  const ver = async (t, esp) => { const r = await ent(t); const v = r && r.pedido === 'moneda' ? r.dicho.map(d => d.id + ':' + d.e + (d.max ? ':' + d.max : '') + (d.suma ? ':suma' : '')).join() : r && r.pedido; chk(v === esp, '"' + t + '" -> ' + esp, JSON.stringify(r)); };
  for (const [t, e] of [['hay usdt', 'BINANCE:si'], ['No hay bs', 'Venezuela:no'], ['usdt listo por hoy', 'BINANCE:agotado'], ['hay zelle hasta 500$', 'ZELLE:si:500'], ['hay usdt, no hay bs', 'BINANCE:si,Venezuela:no'], ['esperando usdt y bs', 'BINANCE:no,Venezuela:no'], ['Ya llegó usdt', 'BINANCE:si'],
    ['Si hay bolivares  $5000', 'Venezuela:si:5000'], ['quedan 5.000$ en bs', 'Venezuela:si:5000'], ['hay 500 usdt', 'BINANCE:si:500'],
    ['Entraron 4.000$ de bs', 'Venezuela:si:4000:suma'], ['hay 2000$ mas en bs', 'Venezuela:si:2000:suma'], ['pedí $4000 de bolívares', 'Venezuela:si:4000:suma'], ['llegaron 500 usdt', 'BINANCE:si:500:suma'],
    ['¿Cuánto queda de usdt?', 'moneda_ver'], ['cuanto hay de bs ahorita', 'moneda_ver'],
    ['hay usdt?', 'moneda_ver'], ['¿qué moneda hay hoy?', 'moneda_ver'], ['usdt listo', 'preguntar']]) await ver(t, e);
  for (const t of ['hay bs que pagarle a Pedro', 'Quedan 954.000bs', 'En total van 8000$ hoy en bs', 'hay un pedido de usdt pendiente', '¿cuánto hay en bolívares por cobrar?', 'cuenta Ecuador', 'tasa usdt mayor']){ const r = await ent(t); chk(!r || !/^moneda/.test(r.pedido), '"' + t + '" no es eso', JSON.stringify(r)); }
  for (const t of ['no llegaron 4000$ de bs', 'entraron 4000$ de bs a la cuenta de Pedro', 'vendí 3000$ de bs', 'hay bs y usdt 500$', 'hay bs 200$ para Pedro']){ const r = await ent(t); chk(!r || r.pedido !== 'moneda', '"' + t + '": no esta claro, no lo anota', JSON.stringify(r)); }
  const noche = await ent('hay usdt', { ahora: Date.parse('2026-12-22T02:00:00Z') });
  chk(noche.pedido === 'preguntar' && /cerrados/.test(noche.pregunta), 'despues del cierre no se anota, y lo dice', JSON.stringify(noche));
  const r1 = await arma(await ent('hay usdt')), g1 = JSON.parse(r1.guardar);
  chk(/Anotado ✅/.test(r1.texto) && /USDT: \*sí hay\*/.test(r1.texto) && g1.dia === '2026-12-21' && g1.m.BINANCE.e === 'si', 'anota y confirma', JSON.stringify(r1));
  const r2 = await arma(await ent('no hay bs'), r1.guardar), g2 = JSON.parse(r2.guardar);
  chk(g2.m.BINANCE.e === 'si' && g2.m.Venezuela.e === 'no' && /bolívares: \*no hay\*/.test(r2.texto), 'lo segundo no borra lo primero');
  const r3 = JSON.parse((await arma(await ent('no hay bs'), JSON.stringify({ dia: '2026-12-20', m: { ZELLE: { e: 'si' } } }))).guardar);
  chk(!r3.m.ZELLE, 'lo de ayer no se arrastra');
  const v = await arma(await ent('hay usdt?'), r2.guardar);
  chk(!v.guardar && /Lo que me han dicho hoy/.test(v.texto), '"hay usdt?" dice lo anotado y no guarda nada');
  chk(/Hoy no me han dicho/.test((await arma(await ent('hay usdt?'))).texto), '   ...y si nadie ha dicho nada, lo dice');
  const conf = async e => (await correr(cC, { entrada: e, tablas: { 'Armar Respuesta': [r1] } }))[0].texto;
  chk(/Anotado/.test(await conf(r1)) && /No lo pude anotar/.test(await conf({ error: 'x' })), 'si Redis falla, no dice "Anotado"');
  // lo que guarda avisos lo entiende el mayor (misma llave, mismo codigo)
  const may = leer('workflow_mayor.json'), comun = readFileSync('disponibilidad_jk.js', 'utf8').replace(/\r\n/g, '\n').trimEnd();
  chk(nodo(may, 'Redis Leer Monedas').parameters.key === nodo(wf, 'Redis Guardar Monedas').parameters.key && [nodo(may, 'Decidir Publicacion'), nodo(may, 'Hace Falta Publicar?'), nodo(wf, 'Entender Pedido'), nodo(wf, 'Armar Respuesta'), nodo(wfBot, 'Solo Estos Numeros')].every(x => x.parameters.jsCode.replace(/\r\n/g, '\n').includes(comun)), 'los 3 workflows llevan el mismo disponibilidad_jk.js');
}

console.log('');
console.log('=== 8) GRUPO DE ORDENES (23/12) ===');
{
  const code = nodo(wfBot, 'Solo Estos Numeros').parameters.jsCode.replace('const CUENTAS_AVISOS = false;', 'const CUENTAS_AVISOS = true;');
  const ORD = (code.match(/const GRUPO_ORDENES = '([^']+)'/) || [])[1] || '';
  chk(/^\d{15,20}@g\.us$/.test(ORD) && ORD !== AVISOS, 'el grupo de ordenes tiene su id, y no es el de avisos', ORD);
  const filtrar = ({ jid = ORD, fromMe = true, id = 'KELVIN01', message, contextInfo = null }) => {
    const data = { key: { remoteJid: jid, fromMe, id }, pushName: 'Equipo', messageTimestamp: Math.floor(Date.now() / 1000), message };
    if (contextInfo) data.contextInfo = contextInfo;
    const items = [{ json: { body: { data } } }], t$ = hacer$({ 'Clientes Detal Permitidos': [], 'Perfiles Detal App': [], 'Redis Leer Pausa': [{}], 'Redis Leer Aviso': [{}],
      'Grupos Mayor': [{ grupo_jid: ORD, nombre: 'X', tipo: 'cliente', activo: true }], 'Redis Leer Registro': [{}], 'Redis Leer Registro Aviso': [{}], 'Redis Leer Aviso Mayor': [{}] });
    const $ = n => n === 'Webhook Evolution API' ? { all: () => items, first: () => items[0] } : t$(n);
    return new Function('$input', '$', code)({ all: () => [{ json: {} }] }, $).map(i => i.json);
  };
  const T = t => ({ conversation: t });
  const h = filtrar({ message: T('hola') });
  chk(h.length === 1 && h[0].accionPausa === 'cuentas' && h[0].ordenes === true && h[0].jid === ORD && h[0].quien === 'kelvin' && !h[0].mover, 'ordenes: cualquier texto pasa ("hola"), aunque lo carguen en grupos_mayor', JSON.stringify(h));
  chk(filtrar({ fromMe: false, message: T('cuenta Ecuador') })[0].quien === 'equipo' && filtrar({ message: { audioMessage: { seconds: 3 } } })[0].audio === true, '   ...el equipo tambien, y los audios');
  chk(filtrar({ message: T('¿y ayer?'), contextInfo: { stanzaId: '3EB0X', quotedMessage: T('algo') } })[0].citado === 'algo', '   ...citando, con lo citado');
  chk(!filtrar({ id: '3EB0AB', message: T('cuenta Ecuador') }).length && !filtrar({ message: { imageMessage: { caption: '' } } }).length, '   ...lo del bot y las fotos: nada');
  const m = filtrar({ jid: AVISOS, message: T('hay bs $4000') })[0], q = filtrar({ jid: AVISOS, message: T('¿y ayer?'), contextInfo: { stanzaId: '3EB0X', quotedMessage: T('algo') } })[0];
  chk(m.mover === true && !m.ordenes && q && !q.mover, 'avisos: una orden sin citar va con mover; una pregunta citando un aviso no', JSON.stringify([m, q]));

  const cE = nodo(wf, 'Entender Pedido').parameters.jsCode, cA = nodo(wf, 'Armar Respuesta').parameters.jsCode, ahora = Date.parse('2026-12-21T16:00:00Z');
  const ent = async (texto, o) => (await correr(cE, { entrada: Object.assign({ texto, msgId: 'M1', jid: ORD, quien: 'kelvin' }, o), ahora }))[0] || null;
  const O = { ordenes: true }, A = { mover: true, jid: AVISOS };
  for (const t of ['hay bs $4000', 'cuenta Ecuador', '¿Cuánto debe Juan Pérez?', 'pizarra mayor']){ const r = await ent(t, A); chk(r && r.pedido === 'preguntar' && /Ordenes Para el BOT/.test(r.pregunta) && r.jid === AVISOS, 'en avisos "' + t + '" -> dice donde va', JSON.stringify(r)); }
  for (const t of ['¿ya almorzaste?', 'ya le pagué al cliente']){ const r = await ent(t, A); chk(!r, 'en avisos "' + t + '" -> callado', JSON.stringify(r)); }
  for (const [t, e] of [['cuenta Ecuador', 'cuenta'], ['100$ Ecuador a Colombia', 'cotizar'], ['tasa Colombia mayor', 'tasa_par'], ['¿qué moneda hay?', 'moneda_ver'], ['hola', 'preguntaIA'], ['anota que hoy abrimos tarde', 'preguntaIA'], ['hay bs 4000', 'preguntar']]){ const r = await ent(t, O); chk(r && r.pedido === e && r.ordenes === true, 'en ordenes "' + t + '" -> ' + e, JSON.stringify(r)); }
  const lista = async (t, esp, falt = '') => { const r = await ent(t, O), v = r && r.pedido === 'moneda' ? r.dicho.map(d => d.id + ':' + d.e + (d.max ? ':' + d.max : '') + (d.suma ? ':suma' : '')).sort().join() : r && r.pedido; chk(v === esp && (r.faltan || []).join() === falt, 'lista "' + t.replace(/\n/g, ' / ') + '"', JSON.stringify(r)); };
  await lista('Hay:\nColombia $2000\nPerú 1.500$\nChile no\n🇻🇪 Venezuela $4000', 'Chile:no,Colombia:si:2000,Perú:si:1500,Venezuela:si:4000');
  await lista('Países que hay hoy:\nColombia\nPerú\nPanamá\nCuba', 'Colombia:si,Cuba:si,Panamá:si,Perú:si');
  await lista('Colombia $2000\nPerú $1000\nMarte $300', 'Colombia:si:2000,Perú:si:1000', 'Marte $300');
  await lista('hay Colombia, Perú, Chile', 'Chile:si,Colombia:si,Perú:si');
  await lista('No hay:\nPerú\nChile', 'Chile:no,Perú:no');
  await lista('Si hay Colombia\nSi hay Perú\nSi hay Chile\nSi hay Argentina\nSi hay Brasil\nSi hay Bolivia\nSi hay Uruguay\nSi hay Paraguay\nSi hay México\nSi hay Europa\nSi hay Zelle', 'Argentina:si,Bolivia:si,Brasil:si,Chile:si,Colombia:si,Europa:si,México:si,Paraguay:si,Perú:si,Uruguay:si,ZELLE:si');
  // (23/12, Kelvin) "solo envio": se manda a ese pais, pero no se recibe desde alla
  const soloE = async (t, esp, falt = '') => { const r = await ent(t, O), v = r && r.pedido === 'moneda' ? r.dicho.map(d => d.id + ':' + d.e + (d.max ? ':' + d.max : '') + (d.solo ? ':' + d.solo : '')).sort().join() : r && r.pedido; chk(v === esp && ((r && r.faltan) || []).join() === falt, 'solo envio "' + t.replace(/\n/g, ' / ') + '"', JSON.stringify(r)); };
  const LISTA_SOLO = 'Si hay Perú\nSi hay Colombia\nSi hay México\nSi hay Chile solo(envío)\nSi hay Brasil solo(envió)';
  await soloE(LISTA_SOLO, 'Brasil:si:envio,Chile:si:envio,Colombia:si,México:si,Perú:si');
  for (const t of ['Si hay Chile solo envío', 'hay chile solo para enviar', 'Chile solo envíos', 'hay solo envío a Chile', 'solo enviamos a Chile']) await soloE(t, 'Chile:si:envio');
  await soloE('hay Chile solo envío hasta 500$', 'Chile:si:500:envio'); await soloE('Si hay Chile', 'Chile:si'); await soloE('hay envío Chile', 'Chile:si');
  await soloE('Hay:\nPerú\nColombia\nChile solo recibo', 'Chile:si:recibo,Colombia:si,Perú:si');
  for (const t of ['si ha republica dominicana (solo recibir)', 'Si hay República Dominicana solo recibo', 'dominicana solo para recibir', 'solo recibimos de república dominicana']) await soloE(t, 'Dominicana:si:recibo');
  await soloE('Hay:\nPerú\nColombia\nChile solo mañana', 'Colombia:si,Perú:si', 'Chile solo mañana');
  for (const t of ['no hay Chile solo envío', 'no hay Chile solo recibir', 'Chile solo envío solo recibo', 'solo Chile me falta']) chk(((await ent(t, O)) || {}).pedido !== 'moneda', '"' + t + '" no se anota');
  {
    const anota = async (t, monedas) => (await correr(cA, { ahora, tablas: { 'Entender Pedido': [await ent(t, O)], 'Redis Leer Monedas': [{ monedas }], 'Pedidos de Moneda': [] } }))[0];
    const a1 = await anota(LISTA_SOLO, null), g1 = JSON.parse(a1.guardar).m;
    chk(/pesos chilenos: \*sí hay\*, \*solo para enviar\*/.test(a1.texto) && /reales: \*sí hay\*, \*solo para enviar\*/.test(a1.texto) && /soles: \*sí hay\*(?:\n|$)/.test(a1.texto) && !/no lo entendí/.test(a1.texto), 'solo envio: lo anota y lo dice', a1.texto);
    chk(g1.Chile.solo === 'envio' && g1.Brasil.solo === 'envio' && !g1['Perú'].solo, '   ...y lo guarda');
    chk(!JSON.parse((await anota('Si hay Chile', a1.guardar)).guardar).m.Chile.solo, '   ..."Si hay Chile" lo quita');
    chk(/pesos dominicanos: \*sí hay\*, \*solo para recibir\* \(no enviamos hacia allá\)/.test((await anota('si ha republica dominicana (solo recibir)', null)).texto), '   ...solo recibir: tambien lo dice');
    const a2 = await anota('hay Chile solo envío hasta 500$', null), g2 = JSON.parse((await anota('entraron 200$ de chile', a2.guardar)).guardar).m.Chile;
    chk(g2.max === 700 && g2.solo === 'envio', '   ...y al sumarle sigue siendo solo envio', JSON.stringify(g2));
  }
  chk((await ent('100$ Ecuador a Colombia, Perú', O)).pedido !== 'moneda' && (await ent('Colombia\nPerú', O)).pedido !== 'moneda', 'dos paises sin decir que hay: no es una lista');
  const r = (await correr(cA, { ahora, tablas: { 'Entender Pedido': [await ent('Hay:\nColombia $2000\nBolivia $500\nPerú\nMarte $3', O)], 'Redis Leer Monedas': [{ monedas: null }], 'Pedidos de Moneda': [] } }))[0];
  chk(/Anotado ✅/.test(r.texto) && /hasta 2000\$, y voy restando lo que pasen a COLOMBIA/.test(r.texto) && /hasta 500\$; no le resto/.test(r.texto) && /no lo anoté:\n• Marte \$3/.test(r.texto) && r.jid === ORD, 'anota la lista, dice lo que no entendio y contesta en ordenes', r.texto);
  // (23/12) corregir la cotizacion anterior sin repetirla, tambien citandola
  const sigue = async (t, esp, citado = '') => { const memoria = {}; await correr(cE, { entrada: { texto: 'Cuanto de ecuador a Colombia $50', msgId: 'M0', jid: ORD, quien: 'kelvin', ordenes: true }, ahora, memoria });
    const j = ((await correr(cE, { entrada: { texto: t, citado, msgId: 'M1', jid: ORD, quien: 'kelvin', ordenes: true }, ahora: ahora + 60000, memoria }))[0] || {});
    const v = j.pedido === 'cotizar' ? [j.paises.join('>'), j.modo, j.monto, j.inversa ? 'inv' : ''].join() : j.pedido; chk(v === esp, 'tras cotizar, "' + t + '"' + (citado ? ' (citando)' : '') + ' -> ' + esp, JSON.stringify(j)); };
  const COT = '💱 *Ecuador ➔ Colombia* (DETAL)';
  for (const t of ['A pero es al mayor', 'no, es al mayor', '¿y al mayor?', 'y en mayor cuánto es?']){ await sigue(t, 'ecuador>colombia,mayor,50,'); await sigue(t, 'ecuador>colombia,mayor,50,', COT); }
  await sigue('perdón, al detal', 'ecuador>colombia,detal,50,'); await sigue('mejor 200$ al mayor', 'ecuador>colombia,mayor,200,'); await sigue('y para que lleguen 200000?', 'ecuador>colombia,,200000,inv');
  for (const t of ['el mayor me escribió', '¿Cuánto vendió el mayor?', 'ganancia del mayor', 'gracias', 'ok']) await sigue(t, 'preguntaIA');
  await sigue('¿y al mayor?', 'preguntaIA', 'Ganancia del detal: 100$');
  // (23/12) que cuenta va hoy: la da la hoja, nunca la IA
  const cta = async (t, esp, previo = '', citado = '') => { const memoria = {}; if (previo) await correr(cE, { entrada: { texto: previo, msgId: 'M0', jid: ORD, ordenes: true }, ahora, memoria });
    const j = ((await correr(cE, { entrada: { texto: t, citado, msgId: 'M1', jid: ORD, ordenes: true }, ahora: ahora + 60000, memoria }))[0] || {});
    const v = j.pedido === 'cuenta' ? [j.paises.join('>'), j.modo, j.explica ? 'explica' : ''].join() : j.pedido; chk(v === esp, (previo ? 'tras "' + previo + '", ' : '') + '"' + t + '" -> ' + esp, JSON.stringify(j)); return j; };
  await cta('Que cuenta se usará hoy en ecuador al mayor', 'ecuador,mayor,'); await cta('cual es la cuenta de hoy de Perú', 'peru,,'); await cta('que cuenta le paso a los clientes hoy en Ecuador', 'ecuador,,');
  for (const t of ['¿cuánto hay en la cuenta de Ecuador?', 'saldo de la cuenta pichincha', 'la cuenta de Ecuador esta mala']) await cta(t, 'preguntaIA');
  await cta('que cuenta va mañana en Ecuador', 'preguntar'); await cta('qué cuenta toca hoy?', 'preguntar');
  const CTA = 'cuenta Ecuador mayor';
  for (const t of ['Esa era ayer 22/12 no? Hoy toca otra', 'no es esa']){ await cta(t, 'ecuador,mayor,explica', CTA); await cta(t, 'ecuador,mayor,explica', CTA, '*CUENTA AUTORIZADA*'); }
  await cta('pero al detal', 'ecuador,detal,', CTA); await cta('y la de Perú', 'peru,mayor,', CTA); await cta('100$ Ecuador a Colombia', 'cotizar', CTA); await cta('ganancia de ayer', 'preguntaIA', CTA);
  await cta('hoy pasa la internacional de Prueba', 'cuenta_hoy', CTA, '*CUENTA AUTORIZADA*');
  const ex = await correr(cA, { ahora, tablas: { 'Entender Pedido': [{ pedido: 'cuenta', paises: ['ecuador'], modo: 'mayor', explica: true, jid: ORD, msgId: 'M1' }], 'Consultar Tasas': [{ data: CSV_T }], 'Consultar Cuentas': [{ data: CSV_C }], 'Redis Leer Monedas': [{ monedas: null }], 'Pedidos de Moneda': [] } });
  chk(ex.length === 2 && /turno de la hoja/.test(ex[1].texto) && ex.every(x => x.jid === ORD), 'reclama la cuenta: la vuelve a dar y dice por que es esa', JSON.stringify(ex));
  const prompt = JSON.stringify(wf.nodes.map(x => x.parameters));
  chk(/NUNCA son un dato ni una respuesta/.test(prompt) && !/hoy pasa la internacional de Dar[^"]*tasa Colombia mayor/.test(prompt), 'los ejemplos de la IA no traen un titular real');
  chk(/GRUPO DE ORDENES/.test(prompt) && /QUIEN ESCRIBE/.test(prompt), 'la IA sabe que es el grupo de ordenes y quien escribe');
}

console.log(fallos ? 'FALLARON ' + fallos : 'TODO OK');
process.exit(fallos ? 1 : 0);
