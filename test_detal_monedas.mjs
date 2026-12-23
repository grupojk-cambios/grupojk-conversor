// El bot del detal respeta lo que el equipo anota en el grupo de ordenes: "solo envio", "solo recibir" y "no hay" (Kelvin, 23/12).
// Datos inventados. Correr con:  node test_detal_monedas.mjs
import { readFileSync } from 'fs';
const wf = JSON.parse(readFileSync('workflow_ia_atencion.json', 'utf8').replace(/^\uFEFF/, ''));
const nodo = n => wf.nodes.find(x => x.name === n);
const principal = nodo('Code in JavaScript').parameters.jsCode, calculadora = nodo('Calculadora de Conversion').parameters.jsCode;
let f = 0; const chk = (c, t, d = '') => { if (!c) f++; console.log('  ' + (c ? 'OK   ' : 'FALLO') + ' ' + t + (c ? '' : ' -> ' + d)); };

const TASAS = ['Pais,Tasa Envio,Margen Envio,Tasa Recibo,Margen Recibo,Codigo,Moneda', 'Ecuador,1,0,1,0,USD,Dolares', 'Chile,900,5,950,5,CLP,Pesos chilenos', 'Colombia,3600,5,3700,5,COP,Pesos colombianos',
  'Venezuela,1000,5,1100,5,VES,Bolivares', 'Republica Dominicana,60,5,62,5,DOP,Pesos dominicanos', 'Efectivo Venezuela-Zulia,1,5,1,5,USD,Dolares'].join('\n');
const fila = (p, n) => p + ',Banco,si,"*CUENTA AUTORIZADA*\n' + n + '\nPersona Prueba",,';
const CUENTAS = ['Pais,Metodo,Disponible,Datos,Notas,Tipo', fila('Ecuador', '000-111'), fila('Chile', '000-222'), fila('Colombia', '000-333')].join('\n');
const hoy = new Date(Date.now() - 5 * 3600000).toISOString().slice(0, 10);
function correr(m, { dia = hoy, tel = '593990000001', redis } = {}){
  const sd = {};
  const T = { 'Consultar Tasas': { data: TASAS }, 'Consultar Cuentas': { data: CUENTAS }, 'Cuando lo Llama el Bot': { body: { data: { key: { remoteJid: tel + '@s.whatsapp.net' } } } },
    'Redis Leer Monedas': redis || { monedas: m ? JSON.stringify({ dia, m }) : null } };
  const $ = n => T[n] ? { first: () => ({ json: T[n] }), all: () => [{ json: T[n] }] } : { first: () => ({ json: {} }), all: () => [] };
  const r = new Function('$', '$getWorkflowStaticData', principal)($, () => sd)[0].json;
  const calc = (o, d, monto = 100) => JSON.parse(new Function('query', '$getWorkflowStaticData', calculadora)({ pais_origen: o, pais_destino: d, monto, direccion: 'directa', modo: 'detal' }, () => sd));
  return { r, calc };
}
const paisesIA = x => x.r.cuentasIA.map(c => c.Pais).sort().join();
const SOLO = { Chile: { e: 'si', solo: 'envio' }, Dominicana: { e: 'si', solo: 'recibo' }, Colombia: { e: 'si' } };

console.log('=== sin nada anotado, todo como siempre ===');
for (const [t, x] of [['nadie ha dicho nada', correr(null)], ['lo de AYER no vale', correr(SOLO, { dia: '2026-01-01' })], ['Redis fallo', correr(null, { redis: { error: 'x' } })], ['"si hay" normal', correr({ Chile: { e: 'si' }, Venezuela: { e: 'si', max: 500 } })]])
  chk(x.r.monedasHoyTexto === '' && paisesIA(x) === 'Chile,Colombia,Ecuador' && x.calc('Chile', 'Colombia').ok && x.calc('Ecuador', 'Republica Dominicana').ok && !x.calc('Ecuador', 'Venezuela').aviso, t, JSON.stringify(x.r));

console.log('=== solo envio / solo recibir ===');
const s = correr(SOLO), de = s.calc('Chile', 'Colombia'), a = s.calc('Ecuador', 'Republica Dominicana');
chk(!de.ok && /NO RECIBIMOS dinero desde Chile/.test(de.error) && !/\d/.test(de.error), 'pagar DESDE Chile: la calculadora no da tasa', JSON.stringify(de));
chk(s.calc('Ecuador', 'Chile').ok && s.calc('Colombia', 'Chile').ok, 'enviar HACIA Chile: cotiza normal');
chk(!a.ok && /NO ENVIAMOS a Republica Dominicana/.test(a.error), 'enviar HACIA Dominicana: no da tasa', JSON.stringify(a));
chk(s.calc('Republica Dominicana', 'Ecuador').ok && s.calc('Ecuador', 'Colombia').ok, 'pagar DESDE Dominicana, y los demas: normal');
chk(paisesIA(s) === 'Colombia,Ecuador' && s.r.cuentas.length === 3, 'la IA no recibe la cuenta de Chile (el resto del bot la sigue reconociendo)', paisesIA(s));
chk(/Chile: SOLO ENVIAMOS/.test(s.r.monedasHoyTexto) && /República Dominicana: SOLO RECIBIMOS/.test(s.r.monedasHoyTexto) && !/Colombia/.test(s.r.monedasHoyTexto), 'se lo explica a la IA', s.r.monedasHoyTexto);
const col = correr({ Colombia: { e: 'si', solo: 'envio' } }, { tel: '573000000001' }).r.clienteContexto;
chk(/HOY NO RECIBIMOS desde Colombia/.test(col) && !/un asesor se la pasa/.test(col), 'cliente con numero de Colombia: no le ofrece esa cuenta', col);

console.log('=== no hay ===');
const n = correr({ Venezuela: { e: 'no' }, Chile: { e: 'agotado' } }), v = n.calc('Ecuador', 'Venezuela');
chk(v.ok && /esperando moneda/.test(v.aviso) && /ya no hay/.test(n.calc('Ecuador', 'Chile').aviso), 'cotiza y avisa que ahorita no hay', JSON.stringify(v));
chk(!n.calc('Venezuela', 'Ecuador').aviso && !n.calc('Ecuador', 'Efectivo Venezuela Zulia').aviso, 'pagar desde Venezuela y el efectivo: sin aviso');
chk(/De momento no tenemos bolívares, pero sí tendremos/.test(n.r.monedasHoyTexto) && paisesIA(n) === 'Chile,Colombia,Ecuador', 'se lo explica a la IA y las cuentas siguen');

const prompt = nodo('AI Agent').parameters.options.systemMessage;
chk(prompt.includes('json.monedasHoyTexto') && prompt.includes('json.cuentasIA ||'), 'el texto de la IA lo trae');
console.log(f ? 'FALLARON ' + f : 'TODO OK'); process.exit(f ? 1 : 0);
