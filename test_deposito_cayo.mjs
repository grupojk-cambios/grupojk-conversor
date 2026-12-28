// 28/12 (Kelvin): la operadora reacciona a la foto del deposito en el grupo y al cliente se le marca su comprobante.
// Cualquier emoji = si cayo (✅); solo la X = no cayo (❌ y un mensaje). Datos INVENTADOS. Correr con:  node test_deposito_cayo.mjs
import { readFileSync } from 'fs';
const leer = f => JSON.parse(readFileSync(f, 'utf8').replace(/^\uFEFF/, ''));
const OP = leer('workflow_operadoras.json'), DIA = leer('workflow_operacion_publicar.json'), NOCHE = leer('workflow_liberar_noche.json'), BOT = leer('workflow_bot_whatsapp_v12.json');
const nodo = (w, n) => { const x = w.nodes.find(y => y.name === n); if (!x) throw new Error('no existe ' + n); return x; };
let f = 0; const chk = (c, t, d = '') => { if (!c) f++; console.log('  ' + (c ? 'OK   ' : 'FALLO') + ' ' + t + (c ? '' : ' -> ' + d)); };
const ev = (expr, $, $json, i = 0) => new Function('$', '$json', '$itemIndex', 'return (' + String(expr).replace(/^=\{\{/, '').replace(/\}\}$/, '') + ');')($, $json, i);
const JID = '593990000001@s.whatsapp.net';

// Un Redis de mentira y el recorrido completo: reaccion -> marca -> (20 s) -> lo que se le manda al cliente
const redis = {};
const reacciona = (stanzaId, emoji) => {
  const datos = { 'Cuando lo Llama el Bot': { accionPausa: 'efectivo', stanzaId, emoji, jidGrupo: 'g' } };
  const $ = n => { if (!(n in datos)) throw new Error('nodo inesperado ' + n); return { first: () => ({ json: datos[n] }) }; };
  const js = (n, entra) => new Function('$', '$input', nodo(OP, n).parameters.jsCode)($, { first: () => ({ json: entra }) });
  const get = (n, entra) => { const p = nodo(OP, n).parameters; datos[n] = { [p.propertyName]: redis[ev(p.key, $, entra)] || null }; return datos[n]; };
  get('Redis Leer Foto Deposito', datos['Cuando lo Llama el Bot']); get('Redis Leer Marca Deposito', {});
  const r = js('Evaluar Marca Deposito', {});
  if (!r.length) return () => [];
  datos['Evaluar Marca Deposito'] = r[0].json;
  const g = nodo(OP, 'Redis Guardar Marca Deposito').parameters; redis[ev(g.key, $, r[0].json)] = ev(g.value, $, r[0].json);
  return () => {                                             // despues de los 20 segundos
    const v = js('Marca Deposito Vigente', get('Redis Releer Marca Deposito', {}));
    if (!v.length) return [];
    const env = [JSON.parse(ev(nodo(OP, 'Marcar Comprobante del Cliente').parameters.jsonBody, $, v[0].json))];
    for (const x of js('Solo si No Cayo', {})) env.push(JSON.parse(ev(nodo(OP, 'Avisar Deposito No Cayo').parameters.jsonBody, $, x.json)));
    return env;
  };
};
let reloj = 1000; Date.now = () => (reloj += 1000);

console.log('=== lo que se anota al publicar la foto ===');
const fotos = [{ idFoto: 'CLI-1' }, { idFoto: 'CLI-2' }];
const sep = { all: () => fotos.map(json => ({ json })) };
const dia = i => ev(nodo(DIA, 'Marcar Publicacion Imagen').parameters.value, n => n === 'Separar Fotos' ? sep : { first: () => ({ json: { jid: JID, nombreMostrar: 'Ana Prueba', idCuenta: 'C1', idImagen: 'CLI-1' } }) }, {}, i);
const noche = i => ev(nodo(NOCHE, 'Marcar Publicacion Captura').parameters.value, n => n === 'Separar Fotos' ? sep : { first: () => ({ json: { jid: JID, nombre: 'Ana Prueba', filas: [{ idCuenta: 'C1' }], idImagen: 'CLI-1' } }) }, {}, i);
for (const [q, g] of [['de dia', dia], ['de noche', noche]]) {
  const a = JSON.parse(g(0)), b = JSON.parse(g(1));
  chk(a.idFoto === 'CLI-1' && b.idFoto === 'CLI-2' && b.idCaptura === 'CLI-1' && b.jid === JID && b.idCuenta === 'C1', q + ': cada foto con SU comprobante, y lo demas igual', g(1));
  chk(JSON.parse(g(5)).idFoto === '' && JSON.parse(g(5)).jid === JID, q + ': si faltara el dato, la publicacion se anota igual');
}
redis['grupoMsg:G1'] = dia(0); redis['grupoMsg:G2'] = dia(1);
redis['grupoMsg:CTA'] = JSON.stringify({ jid: JID, idCuenta: 'C1', idCaptura: 'CLI-1', grupo: '' });

console.log('=== si cayo ===');
let n = 0;
for (const e of ['👍', '✅', '🙏🏽', '👌', '👊', '🫱🏻‍🫲🏻', '❤️', '😂', '✔️', '💯', '👎']) {
  redis['grupoMsg:E' + (++n)] = dia(0);
  const s = reacciona('E' + n, e)();
  chk(s.length === 1 && s[0].reaction === '✅' && s[0].key.id === 'CLI-1' && s[0].key.remoteJid === JID && s[0].key.fromMe === false, e + ' -> ✅ en el comprobante, sin mensaje', JSON.stringify(s));
}
console.log('=== no cayo ===');
for (const e of ['❌', '✖️', '✖', '❎']) {
  redis['grupoMsg:X' + (++n)] = dia(1);
  const s = reacciona('X' + n, e)();
  chk(s.length === 2 && s[0].reaction === '❌' && s[0].key.id === 'CLI-2' && s[1].number === JID && /no nos ha caído.*verifícalo/.test(s[1].text) && s[1].quoted.key.id === 'CLI-2', e + ' -> ❌ en ESE comprobante (el segundo) y el mensaje citandolo', JSON.stringify(s));
}
console.log('=== repetidos y correcciones ===');
chk(reacciona('G1', '❌')().length === 2, 'primera ❌: se avisa');
chk(reacciona('G1', '❌')().length === 0 && reacciona('G1', '✖️')().length === 0, 'otra operadora pone la X tambien: no se le repite');
{ const s = reacciona('G1', '👍')(); chk(s.length === 1 && s[0].reaction === '✅', 'despues cae y ponen 👍: cambia a ✅', JSON.stringify(s)); }
{ const a = reacciona('G2', '❌'), b = reacciona('G2', '✅'); const s1 = a(), s2 = b();
  chk(s1.length === 0 && s2.length === 1 && s2[0].reaction === '✅', 'se equivoca con ❌ y corrige antes de 20 segundos: al cliente solo le llega ✅', JSON.stringify([s1, s2])); }
console.log('=== lo que no hace nada ===');
chk(reacciona('CTA', '👍')().length === 0, 'reaccionar a la cuenta');
chk(reacciona('OTRO', '❌')().length === 0, 'reaccionar a otro mensaje del grupo');
redis['grupoMsg:VACIO'] = dia(0); chk(reacciona('VACIO', '')().length === 0, 'quitar el emoji');

console.log('=== conexiones ===');
const sale = (w, k, i = 0) => (((w.connections[k] || {}).main || [])[i] || []).map(x => x.node).join();
chk(sale(OP, 'Router Operadoras', 3) === 'Redis Leer Efectivo Pendiente,Redis Leer Foto Deposito', 'la reaccion va al efectivo (como antes) y al deposito', sale(OP, 'Router Operadoras', 3));
const cad = ['Redis Leer Foto Deposito', 'Redis Leer Marca Deposito', 'Evaluar Marca Deposito', 'Redis Guardar Marca Deposito', 'Esperar 20s por si Corrige', 'Redis Releer Marca Deposito', 'Marca Deposito Vigente', 'Marcar Comprobante del Cliente', 'Solo si No Cayo', 'Avisar Deposito No Cayo'];
chk(cad.slice(0, -1).every((x, i) => sale(OP, x) === cad[i + 1]), 'la cadena');
chk(nodo(OP, cad[4]).parameters.amount === 20 && nodo(OP, cad[4]).parameters.unit === 'seconds', 'espera 20 segundos');
chk(new Set(OP.nodes.map(x => x.position.join())).size === OP.nodes.length && new Set(OP.nodes.map(x => x.id)).size === OP.nodes.length, 'ningun nodo encima de otro ni con id repetido');
chk(BOT.nodes.some(x => /msg\.reactionMessage\)\{[\s\S]{0,400}accionPausa: 'efectivo', stanzaId: rId/.test((x.parameters || {}).jsCode || '')), 'el bot principal pasa todas las reacciones del grupo');
console.log(f ? 'FALLARON ' + f : 'TODO OK'); process.exit(f ? 1 : 0);
