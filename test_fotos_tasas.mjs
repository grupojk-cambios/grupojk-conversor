// Prueba la lectura de FOTOS del bot de tasas (03/12).
// Caso real: Kelvin mando "Miguelacho" en un mensaje y despues la FOTO de la tarjeta
// "TASAS DEL DIA" de ese proveedor. El bot solo leia texto y la foto se perdia.
// Ahora: la foto se transcribe con IA, entra a la pausa marcada con [FOTO], el nombre suelto se
// le pega arriba, y ese texto va SIEMPRE a la IA de tasas (nunca al parser de texto).
//
// Uso: node test_fotos_tasas.mjs   (despues de correr build_tasas_proveedores.ps1)

import { readFileSync } from 'fs';

const wf = JSON.parse(readFileSync('workflow_tasas_proveedores.json', 'utf8').replace(/^﻿/, ''));
const nodo = n => wf.nodes.find(x => x.name === n);
const cod = n => nodo(n).parameters.jsCode;

const CSV = 'https://docs.google.com/spreadsheets/d/e/2PACX-1vRwirpun5iWeuc7fc0mvv-nXQl-2ZyJMkOOJbNGLoh9U5qb5Hy9SRKnldeifWHp8a10MC1UK_0DU8co/pub?output=csv';
const csv = await (await fetch(CSV + '&n=' + Date.now())).text();

let fallos = 0;
const chk = (ok, etiqueta, detalle = '') => {
  if (!ok) fallos++;
  console.log(`  ${ok ? 'OK   ' : 'FALLO'} ${etiqueta.padEnd(58)} ${detalle}`);
};
const uno = j => ({ first: () => ({ json: j }), all: () => [{ json: j }] });

// Lo que devolveria la IA al transcribir la foto real del 03/12 (tarjeta de Miguelacho).
const TRANSCRIPCION = [
  'TASAS DEL DÍA',
  '- HOY JUEVES',
  'TASA ÚNICA',
  '',
  'ECUADOR - BANCO PICHINCHA',
  '1 a 1',
  '(USD / USDT)',
  '',
  'MÉXICO',
  'Recibimos México y damos USDT',
  '21.60 MXN = 1 USDT',
  '',
  'BRASIL - PIX',
  'Doy por PIX y recibimos USDT',
  '5.42 BRL = 1 USDT',
  '',
  'COLOMBIA - BANCOLOMBIA / NEQUI',
  'Pago por corresponsal y recibimos USDT',
  '3.450 COP = 1 USDT',
  '',
  '+57 321 934 3265'
].join('\n');

// ---------- 1) Prep Debounce ----------
console.log('=== 1) Prep Debounce reconoce la foto ===');
function prep(message) {
  const $ = n => n === 'Telegram Trigger' ? uno({ message }) : uno({});
  return new Function('$', cod('Prep Debounce'))($)[0].json;
}
const fotoMsg = { chat: { id: 627887509 }, photo: [{ file_id: 'chica' }, { file_id: 'mediana' }, { file_id: 'GRANDE' }] };
let p = prep(fotoMsg);
chk(p.esFoto === true, 'foto -> esFoto', String(p.esFoto));
chk(p.fileId === 'GRANDE', 'toma el tamano mas grande (el ultimo)', p.fileId);
chk(p.esRespuestaCorta === false, 'una foto nunca es respuesta corta');
p = prep({ ...fotoMsg, caption: 'si' });
chk(p.esRespuestaCorta === false && p.texto === 'si', 'foto con pie "si" NO confirma nada', JSON.stringify(p.texto));
p = prep({ chat: { id: 1 }, document: { file_id: 'DOC', mime_type: 'image/png' } });
chk(p.esFoto && p.fileId === 'DOC', 'imagen mandada como archivo tambien cuenta');
p = prep({ chat: { id: 1 }, document: { file_id: 'PDF', mime_type: 'application/pdf' } });
chk(!p.esFoto, 'un PDF no es foto');
p = prep({ chat: { id: 1 }, text: 'Si' });
chk(!p.esFoto && p.esRespuestaCorta, 'texto "Si" sigue siendo respuesta corta');

// ---------- 2) Preparar Foto ----------
console.log('=== 2) Preparar Foto arma el pedido a la IA ===');
async function prepararFoto(binary) {
  const ctx = { helpers: { getBinaryDataBuffer: async () => Buffer.from('imagen-falsa') } };
  const AsyncFn = Object.getPrototypeOf(async function () {}).constructor;
  const r = await new AsyncFn('$input', cod('Preparar Foto')).call(ctx, { first: () => ({ json: {}, binary }) });
  return r[0].json;
}
let pf = await prepararFoto({ data: { mimeType: 'application/octet-stream', fileName: 'file_1.jpg' } });
const url = pf.cuerpo.messages[0].content[1].image_url.url;
chk(url.startsWith('data:image/jpeg;base64,'), 'octet-stream se manda como image/jpeg', url.slice(0, 30));
chk(pf.cuerpo.model === 'gpt-4o' && pf.cuerpo.temperature === 0, 'gpt-4o, temperatura 0');
pf = await prepararFoto({ data: { mimeType: 'image/png', fileName: 'x.png' } });
chk(pf.cuerpo.messages[0].content[1].image_url.url.startsWith('data:image/png;'), 'png se respeta');
pf = await prepararFoto({});
chk(pf.sinFoto === true, 'sin binario no revienta');

// ---------- 3) Texto de la Foto ----------
console.log('=== 3) Texto de la Foto ===');
function textoFoto(content, pie) {
  const $ = n => n === 'Prep Debounce' ? uno({ texto: pie }) : uno({});
  const $json = content === null ? {} : { choices: [{ message: { content } }] };
  return new Function('$', '$json', cod('Texto de la Foto'))($, $json)[0].json.texto;
}
let tf = textoFoto(TRANSCRIPCION, '');
chk(tf.startsWith('[FOTO]\nTASAS DEL'), 'marca [FOTO] en la primera linea', JSON.stringify(tf.slice(0, 20)));
tf = textoFoto(TRANSCRIPCION, 'Miguelacho');
chk(tf.startsWith('[FOTO]\nMiguelacho\nTASAS'), 'el pie de foto va arriba (nombre del proveedor)');
chk(textoFoto('SIN TEXTO', '') === '[FOTO]\n', '"SIN TEXTO" queda vacio');
chk(textoFoto(null, '') === '[FOTO]\n', 'si la IA fallo, no revienta');

// ---------- 4) Combinar Mensajes: nombre suelto + lo que sigue ----------
console.log('=== 4) Combinar Mensajes pega el nombre suelto ===');
function combinar(lista) {
  const $ = n => n === 'Redis Leer Mensajes' ? uno({ mensajes: lista }) : uno({});
  return new Function('$', cod('Combinar Mensajes'))($)[0].json;
}
let c = combinar(['Miguelacho', '[FOTO]\n' + TRANSCRIPCION]);
chk(c.mensajes.length === 1, 'nombre + foto = 1 solo mensaje', String(c.mensajes.length));
chk(c.mensajes[0].startsWith('[FOTO]\nMiguelacho\nTASAS'), '[FOTO] sigue arriba y luego el nombre');
c = combinar(['Jesus', '1060']);
chk(c.mensajes.length === 1 && c.mensajes[0] === 'Jesus\n1060', '"Jesus" + "1060" se juntan', JSON.stringify(c.mensajes));
c = combinar(['Jesus 1060', 'Colombia 3400 3425']);
chk(c.mensajes.length === 2, 'mensajes con numeros NO se juntan');
c = combinar(['Miguelacho']);
chk(c.mensajes.length === 1 && c.mensajes[0] === 'Miguelacho', 'nombre solo al final se deja igual');
c = combinar(['Grupo Elite de Cambios Hoy', 'Colombia 3400']);
chk(c.mensajes.length === 2, 'frase de 5 palabras no es un nombre');

// ---------- 5) Interpretar Mensaje ----------
console.log('=== 5) Interpretar Mensaje manda la foto a la IA ===');
function interpretar(lista) {
  const $ = n => {
    if (n === 'Telegram Trigger') return uno({ message: { text: lista.join('\n\n'), chat: { id: 627887509 } } });
    if (n === 'Redis Leer Pendiente') return uno({ pendienteRaw: '' });
    if (n === 'Redis Leer Proveedores') return uno({ provFormatos: '[]' });
    if (n === 'Leer Paises') return uno({ data: csv });
    if (n === 'Combinar Mensajes') return uno({ textoFinal: lista.join('\n\n'), mensajes: lista });
    return uno({});
  };
  return new Function('$', cod('Interpretar Mensaje'))($).map(x => x.json);
}
let r = interpretar(combinar(['Miguelacho', '[FOTO]\n' + TRANSCRIPCION]).mensajes);
chk(r.length === 1 && r[0].accion === 'ia', 'foto -> accion ia (no parser)', r.map(x => x.accion).join(','));
chk(!/^\[FOTO\]/.test(r[0].textoOriginal), 'a la IA le llega sin la marca [FOTO]');
chk(r[0].nombrePuesto === 'Miguelacho', 'detecta el nombre puesto a mano', JSON.stringify(r[0].nombrePuesto));
chk(/21\.60 MXN = 1 USDT/.test(r[0].textoOriginal), 'el texto de la foto llega completo');
chk(/recibimos USDT/.test(r[0].promptSistema) && /1 a 1/.test(r[0].promptSistema), 'el prompt explica el formato "= 1 USDT"');

// Sin la marca, el parser de texto SI se equivocaria (por eso la marca es importante):
const sinMarca = interpretar(['MÉXICO\n21.60 MXN = 1 USDT']);
const malo = sinMarca[0].accion === 'nuevo' && JSON.stringify(sinMarca[0].filas || []).includes('21.6');
console.log(`  (info) sin la marca [FOTO], el parser leeria esto como: ${sinMarca[0].accion}${malo ? ' con 21.6 mal ubicado' : ''}`);

r = interpretar(['[FOTO]\nFeliz Navidad']);
chk(r[0].accion === 'error' && /foto/i.test(r[0].errores), 'foto sin numeros -> aviso claro', JSON.stringify(r[0].errores));

r = interpretar(['Jesus 1060', '[FOTO]\nMiguelacho\n' + TRANSCRIPCION]);
chk(r[0].accion === 'ia' && (r[0].filasPrevias || []).some(f => f.Pais === 'Venezuela' && f.envio === 1060),
    'Jesus + foto en la misma tanda: no se pierde ninguno');

r = interpretar(['Jesus\n1060']);
chk(r[0].accion === 'nuevo' && JSON.stringify(r[0].filas).includes('1080'), '"Jesus" y "1060" en 2 mensajes -> Venezuela 1060/1080');

// ---------- 6) Cableado ----------
console.log('=== 6) Cableado ===');
const destinos = n => ((wf.connections[n] || {}).main || []).map(s => (s || []).map(x => x.node));
chk(JSON.stringify(destinos('Prep Debounce')) === '[["¿Es Foto?"]]', 'Prep Debounce -> ¿Es Foto?');
chk(JSON.stringify(destinos('¿Es Foto?')) === '[["Bajar Foto"],["¿Respuesta Corta?"]]', '¿Es Foto? true->Bajar Foto, false->¿Respuesta Corta?');
chk(JSON.stringify(destinos('Bajar Foto')) === '[["Preparar Foto"]]', 'Bajar Foto -> Preparar Foto');
chk(JSON.stringify(destinos('Preparar Foto')) === '[["Leer Foto con IA"]]', 'Preparar Foto -> Leer Foto con IA');
chk(JSON.stringify(destinos('Leer Foto con IA')) === '[["Texto de la Foto"]]', 'Leer Foto con IA -> Texto de la Foto');
chk(JSON.stringify(destinos('Texto de la Foto')) === '[["Redis Guardar Msg"]]', 'Texto de la Foto -> Redis Guardar Msg');
chk(nodo('Redis Guardar Msg').parameters.messageData === '={{ $json.texto }}', 'Redis Guardar Msg guarda $json.texto');
chk(nodo('Bajar Foto').parameters.download === true && nodo('Bajar Foto').parameters.resource === 'file', 'Bajar Foto descarga el archivo');
chk(nodo('Leer Foto con IA').onError === 'continueRegularOutput', 'si la IA falla, el flujo sigue');

console.log(fallos ? `\n❌ ${fallos} prueba(s) fallaron` : '\n✅ Todas las pruebas pasaron');
process.exit(fallos ? 1 : 0);
