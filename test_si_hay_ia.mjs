// 31/12 (Kelvin): la IA dijo "Por ahora no está disponible" cuando ya habia bolivares. Recorre los nodos reales. Datos INVENTADOS.
// Correr con:  node test_si_hay_ia.mjs
import { readFileSync } from 'fs';
const IA = JSON.parse(readFileSync('workflow_ia_atencion.json', 'utf8').replace(/^\uFEFF/, ''));
const cod = n => IA.nodes.find(y => y.name === n).parameters.jsCode;
let f = 0; const chk = (c, t, d = '') => { if (!c) f++; console.log('  ' + (c ? 'OK   ' : 'FALLO') + ' ' + t + (c ? '' : ' -> ' + (typeof d === 'string' ? d : JSON.stringify(d)))); };
const DIA = Date.parse('2026-11-20T19:00:00Z'), JID = '593990000001@s.whatsapp.net';
const reloj = class extends Date { constructor(...a){ if (a.length) super(...a); else super(DIA); } static now(){ return DIA; } };
const correr = (n, d, entra) => new Function('$', '$input', '$getWorkflowStaticData', 'Date', cod(n))(
  x => { if (!(x in d)) throw new Error('nodo inesperado ' + x); return { first: () => ({ json: d[x] }), all: () => [{ json: d[x] }] }; }, { first: () => ({ json: entra || {} }), all: () => [{ json: entra || {} }] }, () => ({}), reloj)[0].json;
const hoja = (ve = 'Si') => ['Pais,Tasa Envio,Margen Envio,Tasa Recibo,Margen Recibo,Codigo,Moneda,Ciudades,País activo', 'Ecuador,1,0,1,0,USD,Dolares,,Si', 'Colombia,3600,5,3700,5,COP,Pesos,,Si', 'Venezuela,1000,5,1100,5,VES,Bolivares,,' + ve,
  'Chile,900,5,950,5,CLP,Pesos,,No', 'Panama,1,5,1,5,USD,Dolares,,Si', 'Merida-Efectivo Venezuela,1,8,1,8,USD,Dolares,Merida,No'].join('\n');
const SI = { Venezuela: { e: 'si', t: 1, lado: { detal: 'si', mayor: 'no' }, hoja: '', tHoja: DIA - 54 * 60000 } };
function chat(cliente, ia, { m = SI, ve = 'Si', ro = {}, pasos } = {}){
  const d = { 'Consultar Tasas': { data: hoja(ve) }, 'Consultar Cuentas': { data: '' }, 'Cuando lo Llama el Bot': { mensajes: [{ id: 'M', texto: cliente }], jid: JID, mensajeCombinado: cliente, body: { data: { key: { remoteJid: JID } } } },
    'Redis Leer Monedas': { monedas: JSON.stringify({ dia: '2026-11-20', m }) }, 'Consultar Cliente': {}, 'Consultar Mayorista': {}, 'Redis Leer Modo Admin': {}, 'Revisar Operacion': ro };
  const c = d['Code in JavaScript'] = correr('Code in JavaScript', d);
  return { c, r: correr('Respuesta Final', d, { output: ia, recalcular: false, ...(pasos ? { intermediateSteps: pasos } : {}) }).output };
}
const BIEN = 'Sí, ya tenemos bolívares 🙌 ¿Qué monto quieres enviar?';
console.log('=== 1) lo que la IA sabe ===');
const t = chat('hola', 'Hola').c.monedasHoyTexto;
chk(/SI HAY HOY: Colombia \(pesos colombianos\), Venezuela \(bolívares\), Panamá\./.test(t) && /YA CAMBIO/.test(t), 'recibe lo que sí hay, y que vale más que lo de antes', t);
chk(!/SI HAY HOY:[^.]*Venezuela/.test(chat('hola', 'Hola', { ve: 'No', m: {} }).c.monedasHoyTexto), 'Venezuela en No: no sale ahí');
chk(!/SI HAY HOY:[^.]*Venezuela/.test(chat('hola', 'Hola', { m: { Venezuela: { e: 'no', t: 1 } } }).c.monedasHoyTexto), '"no hay bs": tampoco');
console.log('=== 2) si aun asi dice que no ===');
for (const [c, ia] of [['No hay bs', 'Por ahora no está disponible 🙏'], ['No hay bs', 'Por ahora Venezuela no está disponible 🙏'], ['hay bolívares?', 'De momento no tenemos bolívares, pero sí tendremos 🙏'], ['hay bs?', 'En este momento no tenemos bolívares. Te avisamos apenas haya 🙏'], ['ya hay', 'Los bolívares por ahora no hay 🙏'], ['bs', 'Por ahora no estamos enviando a Venezuela 🙏'], ['ya hay', 'Por hoy ya no hay bolívares 🙏']]) chk(chat(c, ia).r === BIEN, c + ' / ' + ia, chat(c, ia).r);
chk(chat('Hola, hay bs?', 'Hola, por ahora no tenemos bolívares 🙏').r === BIEN, 'con saludo pegado', chat('Hola, hay bs?', 'Hola, por ahora no tenemos bolívares 🙏').r);
const x200 = chat('200 de ecuador a venezuela', 'Por ahora Venezuela no está disponible 🙏').r;
chk(/^Sí, ya tenemos bolívares 🙌 ¿Me confirmas el monto y desde dónde envías/.test(x200), 'si ya dio un monto, se lo confirma', x200);
chk(/^Sí, ya estamos enviando a Panamá 🙌/.test(chat('hay para panama?', 'Por ahora Panamá no está disponible 🙏').r), 'un país sin nombre de moneda');
const precio = chat('hay bs? y a pesos?', 'Ahorita no hay bolívares.\nTasa: 3400 COP', { pasos: [{ a: 1 }] }).r;
chk(precio === 'Sí, ya tenemos bolívares 🙌\nTasa: 3400 COP', 'si además traía un precio, se queda', precio);
console.log('=== 3) lo que no se toca ===');
for (const [c, ia, o] of [
  ['hay bs', 'Por ahora Venezuela no está disponible 🙏', { ve: 'No', m: {} }], ['hay bs', 'De momento no tenemos bolívares, pero sí tendremos 🙏', { m: { Venezuela: { e: 'no', t: 1 } } }], ['hay bs', 'Por hoy ya no hay bolívares 🙏', { m: { Venezuela: { e: 'agotado', t: 1 } } }],
  ['a chile', 'Por ahora Chile no está disponible 🙏'], ['de chile a venezuela', 'Por ahora Chile no está disponible 🙏'], ['de chile a venezuela', 'Por ahora no está disponible 🙏'],
  ['hay efectivo en venezuela?', 'Por ahora no está disponible 🙏'], ['hay en merida', 'En este momento no tenemos efectivo en Mérida 🙏'], ['bs', 'No hay problema, envías bolívares cuando quieras'], ['bs', 'No tenemos oficina en Venezuela'],
  ['bs', 'Por ahora no estamos recibiendo desde Venezuela, solo enviamos hacia allá 🙏', { m: { Venezuela: { e: 'si', solo: 'envio', t: 1 } } }], ['hola', 'Hola, ¿en qué te ayudo?'], ['bs', 'No hay comisión en envíos a Venezuela'], ['bs', 'No hay costo extra, la tasa a Venezuela es la misma'], ['bs', 'No hay que pagar nada más por los bolívares']]){ const r = chat(c, ia, o).r; chk(r === ia, c + ' / ' + ia, r); }
const E = 'Recibido ✅ En este momento no tenemos bolívares. Apenas actualicemos la tasa te informamos';
chk(chat('bs', E, { ro: { fraseEspera: E } }).r === E, 'el aviso de "espera moneda" no se toca');
console.log(f ? '\n' + f + ' FALLOS' : '\nTODO OK');
process.exit(f ? 1 : 0);
