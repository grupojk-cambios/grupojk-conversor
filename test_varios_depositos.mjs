// Un cliente que manda VARIOS depositos para una cuenta: al grupo pasan TODAS las fotos (28/12: de $70 + $60 solo paso la primera).
// De dia ("Publicar y Registrar Operacion") y de noche ("Liberar operaciones de la noche"). Datos inventados.
// Correr con:  node test_varios_depositos.mjs
import { readFileSync } from 'fs';
const leer = f => JSON.parse(readFileSync(f, 'utf8').replace(/^\uFEFF/, ''));
const DIA = leer('workflow_operacion_publicar.json'), NOCHE = leer('workflow_liberar_noche.json'), IA = leer('workflow_ia_atencion.json');
const nodo = (wf, n) => { const x = wf.nodes.find(y => y.name === n); if (!x) throw new Error('no existe ' + n); return x; };
let f = 0; const chk = (c, t, d = '') => { if (!c) f++; console.log('  ' + (c ? 'OK   ' : 'FALLO') + ' ' + t + (c ? '' : ' -> ' + d)); };
const ev = (expr, $, $json, idx = 0) => new Function('$', '$json', '$itemIndex', 'return (' + String(expr).replace(/^=\{\{/, '').replace(/\}\}$/, '') + ');')($, $json, idx);
const correr = (wf, n, $, $input) => new Function('$', '$input', nodo(wf, n).parameters.jsCode)($, $input).map(i => i.json);
const CTA = 'Banco Uno\n01020000000000011111\nLuisa Prueba\nV 22222222\n130$', TRANSFERIR = '593961230380-1601657528@g.us';
const cap = (id, monto, moneda = 'USD') => ({ id, monto, moneda, ref: 'R' + id, banco: 'Banco ' + id, huella: 'h' + id, texto: 'x' });

function deDia(capturas, cuentas = [{ idCuenta: 'C1', monto: 130, texto: CTA }], extra = {}){
  const ap = Object.assign({ jid: '593990000001@s.whatsapp.net', numero: '593990000001', nombre: 'Ana', nombreMostrar: 'Ana Prueba', idImagen: (capturas[0] || {}).id || '',
    idCuenta: 'C1', montoComprobante: (capturas[0] || {}).monto, registro: { capturas, cuentas: [] } }, extra);
  const $ = n => {
    if (n === 'Cuando lo Llama el Bot') return { first: () => ({ json: ap }) };
    if (n === 'Separar Cuentas') return { all: () => cuentas.map(json => ({ json })) };
    if (n === 'Enviar Cuenta Grupo') return { all: () => cuentas.map((c, i) => ({ json: { key: { id: 'G-CTA' + (i + 1) } } })) };
    if (n === 'Enviar Imagen Grupo') return { all: () => fotos.map((x, i) => ({ json: { key: { id: 'G-FOTO' + (i + 1) } } })) };
    if (n === 'Separar Fotos') return { all: () => fotos.map(json => ({ json })) };
    if (n === 'Redis Leer ID Imagen') return { first: () => ({ json: { imgKeyId: 'ULTIMA' } }) };
    throw new Error('nodo inesperado ' + n);
  };
  let fotos = [];
  fotos = correr(DIA, 'Separar Fotos', $, { first: () => ({ json: { imgKeyId: 'ULTIMA' } }) });
  return { ap, $, fotos, filas: correr(DIA, 'Armar Fila Supabase', $), aviso: correr(DIA, 'Revisar Montos', $) };
}
const envia = (wf, n, foto, json) => { const p = nodo(wf, n).parameters, $ = x => { if (x === 'Separar Fotos') return { item: { json: foto } }; throw new Error(x); };
  return { url: ev(p.url, $, json), body: JSON.parse(ev(p.jsonBody, $, json)) }; };

console.log('=== de dia ===');
{
  const r = deDia([cap('F1', 70), cap('F2', 60)]);
  chk(r.fotos.map(x => x.idFoto).join() === 'F1,F2', 'dos depositos: salen las DOS fotos, en orden', JSON.stringify(r.fotos));
  chk(r.fotos.map(x => x.texto).join('|') === 'Cliente: Ana Prueba (depósito 1 de 2)|Cliente: Ana Prueba (depósito 2 de 2)', 'cada una dice cual es');
  const e = envia(DIA, 'Enviar Imagen Grupo', r.fotos[1], { base64: 'AAAA', mimetype: 'image/png' });
  chk(/sendMedia/.test(e.url) && e.body.number === TRANSFERIR && e.body.caption === 'Cliente: Ana Prueba (depósito 2 de 2)' && e.body.media === 'AAAA', 'la segunda va al mismo grupo con su texto', JSON.stringify(e));
  const s = envia(DIA, 'Enviar Imagen Grupo', r.fotos[1], { error: 'x' });
  chk(/sendText/.test(s.url) && /depósito 2 de 2\)\n\(No se pudo bajar la foto/.test(s.body.text), 'si una foto no se pudo bajar: se avisa en el grupo', JSON.stringify(s));
  chk(r.filas.length === 1 && r.filas[0].id_msgs_grupo.join() === 'G-CTA1,G-FOTO1,G-FOTO2', 'una sola cuenta, con el id de las dos fotos (la operadora puede responder a cualquiera)', r.filas[0].id_msgs_grupo.join());
  chk(r.filas[0].monto_deposito === 130 && r.filas[0].capturas.length === 2 && r.filas[0].id_msg_captura === 'F1', 'en Supabase: $130 y los dos comprobantes');
  const m = nodo(DIA, 'Marcar Publicacion Imagen').parameters;
  chk(ev(m.key, r.$, { key: { id: 'G-FOTO2' } }) === 'grupoMsg:G-FOTO2' && JSON.parse(ev(m.value, r.$, {})).idCaptura === 'F1', 'la segunda foto queda anotada a nombre del cliente');
}
{
  const r3 = deDia([cap('F1', 70), cap('F2', 60), cap('F3', 20)]);
  chk(r3.fotos.length === 3 && r3.fotos[2].texto === 'Cliente: Ana Prueba (depósito 3 de 3)', 'tres depositos: tres fotos');
  const r1 = deDia([cap('F1', 130)]);
  chk(r1.fotos.length === 1 && r1.fotos[0].idFoto === 'F1' && r1.fotos[0].texto === 'Cliente: Ana Prueba', 'uno solo: como siempre, sin numerar');
  const rep = deDia([cap('F1', 70), cap('F1', 70)]);
  chk(rep.fotos.length === 1, 'la misma foto no sale dos veces');
  const sin = deDia([], undefined, { registro: null });
  chk(sin.fotos.length === 1 && sin.fotos[0].idFoto === 'ULTIMA', 'sin el registro: la ultima imagen del chat, como antes', JSON.stringify(sin.fotos));
}
console.log('=== montos ===');
{
  const dos = [{ idCuenta: 'C1', monto: 70, texto: 'a' }, { idCuenta: 'C2', monto: 60, texto: 'b' }];
  chk(deDia([cap('F1', 70), cap('F2', 60)], dos).aviso.length === 0, 'dos depositos y dos cuentas que suman lo mismo: no avisa');
  const mal = deDia([cap('F1', 70), cap('F2', 50)], dos).aviso;
  chk(mal.length === 1 && /dice \$120 y las 2 cuentas suman \$130/.test(mal[0].aviso), 'si de verdad no suman: avisa con la suma de los depositos', JSON.stringify(mal));
  chk(deDia([cap('F1', 100)], dos).aviso.length === 1, 'con un solo deposito avisa como antes');
  const mix = deDia([cap('F1', 30), cap('F2', 15000, 'VES')], dos);
  chk(mix.filas.every(x => x.monto_deposito === null && x.capturas.length === 2) && mix.aviso.length === 0, 'dolares y bolivares: no se suman ni avisa, y quedan los dos comprobantes', JSON.stringify(mix.filas[0].monto_deposito));
  chk(deDia([cap('F1', 30, ''), cap('F2', 20)]).filas[0].monto_deposito === 50, 'si de una no se sabe la moneda: se suma como antes');
  for (const [wf, n] of [[DIA, 'Separar Cuentas'], [IA, 'Armar Filas Noche']]){
    const fn = new Function(nodo(wf, n).parameters.jsCode.match(/function montoDelDeposito[\s\S]*?\r?\n\}\r?\n/)[0] + 'return montoDelDeposito;')();
    chk(fn({ registro: { capturas: [cap('F1', 70), cap('F2', 60)] } }) === 130 && fn({ registro: { capturas: [cap('F1', 30), cap('F2', 15000, 'VES')] } }, 30) === null, n + ': la cabecera no suma monedas distintas');
  }
}
console.log('=== de noche ===');
{
  const fila = (id, capturas) => ({ id, creado: '2026-12-28T03:00:00Z', whatsapp: '593990000001', nombre_cliente: 'Ana Prueba', estado: 'en_espera', id_msg_captura: 'F1', capturas, cuentas: [{ id: 'C1', texto: CTA, monto: 130 }] });
  const agrupar = filas => new Function('$', '$input', nodo(NOCHE, 'Agrupar Operaciones').parameters.jsCode)(() => ({ all: () => [] }), { all: () => filas.map(json => ({ json })) }).map(i => i.json);
  const prueba = capturas => {
    const op = agrupar([fila(1, capturas)])[0]; let fotos = [], sep = [];
    const $ = n => ({ 'Una por Una': { first: () => ({ json: op }) }, 'Publicar Captura': { all: () => fotos.map((x, i) => ({ json: { key: { id: 'G-FOTO' + (i + 1) } } })) },
      'Separar Cuentas de la Operacion': { all: () => sep.map(json => ({ json })) }, 'Publicar Cuenta': { all: () => [{ json: { key: { id: 'G-CTA1' } } }] } })[n];
    fotos = correr(NOCHE, 'Separar Fotos', $); sep = correr(NOCHE, 'Separar Cuentas de la Operacion', $);
    return { fotos, act: correr(NOCHE, 'Armar Actualizacion', $) };
  };
  const dos = prueba([cap('F1', 70), cap('F2', 60)]);
  chk(dos.fotos.map(x => x.idFoto + x.texto).join('|') === 'F1Cliente: Ana Prueba (depósito 1 de 2)|F2Cliente: Ana Prueba (depósito 2 de 2)', 'al abrir salen las dos fotos', JSON.stringify(dos.fotos));
  chk(dos.act.length === 1 && dos.act[0].id_msgs_grupo.join() === 'G-CTA1,G-FOTO1,G-FOTO2', 'y la fila guarda las dos', JSON.stringify(dos.act));
  chk(prueba(JSON.stringify([cap('F1', 70), cap('F2', 60), cap('F3', 5)])).fotos.length === 3, 'tres fotos (y aunque Supabase las entregue como texto)');
  const uno = prueba(undefined); chk(uno.fotos.length === 1 && uno.fotos[0].idFoto === 'F1' && uno.fotos[0].texto === 'Cliente: Ana Prueba', 'una, o una fila vieja: como siempre');
  chk(envia(NOCHE, 'Publicar Captura', dos.fotos[1], { base64: 'A' }).body.caption === 'Cliente: Ana Prueba (depósito 2 de 2)', 'cada foto con su texto');
  chk(nodo(NOCHE, 'Sticker Pedido Aprobado').executeOnce === true, 'el sticker PEDIDO APROBADO le llega UNA vez al cliente');
}
console.log('=== conexiones ===');
const sale = (wf, n) => ((wf.connections[n] || {}).main || []).map(s => (s || []).map(x => x.node).join('+')).join('|');
chk(sale(DIA, 'Redis Leer ID Imagen') === 'Leer Grupos de Pais' && sale(DIA, 'Separar Cuentas') === '¿Va sin Foto?' && sale(DIA, '¿Va sin Foto?') === 'Cuentas a Publicar|Separar Fotos' && sale(DIA, 'Separar Fotos') === 'Re-descargar Imagen' && sale(DIA, 'Re-descargar Imagen') === 'Enviar Imagen Grupo', 'de dia');
chk(sale(NOCHE, 'Una por Una') === '|Separar Fotos' && sale(NOCHE, 'Separar Fotos') === 'Bajar Captura', 'de noche');
chk(nodo(DIA, 'Leer Grupos de Pais').executeOnce === true, 'los grupos se leen una vez, aunque haya varias fotos');
for (const [wf, a] of [[DIA, 'Re-descargar Imagen'], [NOCHE, 'Bajar Captura']]) chk(/"id": "\{\{ \$json\.idFoto \}\}"/.test(nodo(wf, a).parameters.jsonBody), a + ': baja cada foto');
for (const [wf, a] of [[DIA, 'Enviar Imagen Grupo'], [NOCHE, 'Publicar Captura']]) chk(nodo(wf, a).parameters.options.batching.batch.batchSize === 1, a + ': de a una, en orden');
console.log(f ? 'FALLARON ' + f : 'TODO OK'); process.exit(f ? 1 : 0);
