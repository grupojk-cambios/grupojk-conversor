// El bot del detal respeta lo que el equipo anota en el grupo de ordenes: "solo envio", "solo recibir" y "no hay" (Kelvin, 23/12).
// Datos inventados. Correr con:  node test_detal_monedas.mjs
import { readFileSync } from 'fs';
const wf = JSON.parse(readFileSync('workflow_ia_atencion.json', 'utf8').replace(/^\uFEFF/, ''));
const nodo = n => wf.nodes.find(x => x.name === n);
const principal = nodo('Code in JavaScript').parameters.jsCode, calculadora = nodo('Calculadora de Conversion').parameters.jsCode;
let f = 0; // Lo que se le dice a la IA sin el renglon de lo que SI hay (31/12, si_hay_jk.js; se prueba en test_si_hay_ia.mjs).
const sinSi = x => x.r.monedasHoyTexto.replace(/\n?SI HAY HOY:.*$/, '');
const chk = (c, t, d = '') => { if (!c) f++; console.log('  ' + (c ? 'OK   ' : 'FALLO') + ' ' + t + (c ? '' : ' -> ' + d)); };

const TASAS = ['Pais,Tasa Envio,Margen Envio,Tasa Recibo,Margen Recibo,Codigo,Moneda', 'Ecuador,1,0,1,0,USD,Dolares', 'Chile,900,5,950,5,CLP,Pesos chilenos', 'Colombia,3600,5,3700,5,COP,Pesos colombianos',
  'Venezuela,1000,5,1100,5,VES,Bolivares', 'Republica Dominicana,60,5,62,5,DOP,Pesos dominicanos', 'Efectivo Venezuela-Zulia,1,5,1,5,USD,Dolares'].join('\n');
const fila = (p, n) => p + ',Banco,si,"*CUENTA AUTORIZADA*\n' + n + '\nPersona Prueba",,';
const CUENTAS = ['Pais,Metodo,Disponible,Datos,Notas,Tipo', fila('Ecuador', '000-111'), fila('Chile', '000-222'), fila('Colombia', '000-333')].join('\n');
const hoy = new Date(Date.now() - 5 * 3600000).toISOString().slice(0, 10);
function correr(m, { dia = hoy, tel = '593990000001', redis, tasas = TASAS } = {}){
  const sd = {};
  const T = { 'Consultar Tasas': { data: tasas }, 'Consultar Cuentas': { data: CUENTAS }, 'Cuando lo Llama el Bot': { body: { data: { key: { remoteJid: tel + '@s.whatsapp.net' } } } },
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
  chk(sinSi(x) === '' && paisesIA(x) === 'Chile,Colombia,Ecuador' && x.calc('Chile', 'Colombia').ok && x.calc('Ecuador', 'Republica Dominicana').ok && !x.calc('Ecuador', 'Venezuela').aviso, t, JSON.stringify(x.r));

console.log('=== solo al detal / solo al mayor (26/12) ===');
{ const d = correr({ Venezuela: { e: 'si', lado: { detal: 'si', mayor: 'no' } } }), y = correr({ Venezuela: { e: 'si', lado: { detal: 'no', mayor: 'si' } } });
  chk(sinSi(d) === '' && !d.calc('Ecuador', 'Venezuela').aviso, '"solo al detal": el detal vende normal', d.r.monedasHoyTexto);
  chk(/De momento no tenemos bolívares/.test(y.r.monedasHoyTexto), '"solo al mayor": el detal dice que de momento no hay', y.r.monedasHoyTexto); }

console.log('=== solo envio / solo recibir ===');
const s = correr(SOLO), de = s.calc('Chile', 'Colombia'), a = s.calc('Ecuador', 'Republica Dominicana');
chk(!de.ok && /NO RECIBIMOS dinero desde Chile/.test(de.error) && !/\d/.test(de.error), 'pagar DESDE Chile: la calculadora no da tasa', JSON.stringify(de));
chk(s.calc('Ecuador', 'Chile').ok && s.calc('Colombia', 'Chile').ok, 'enviar HACIA Chile: cotiza normal');
chk(!a.ok && /NO ENVIAMOS a Republica Dominicana/.test(a.error), 'enviar HACIA Dominicana: no da tasa', JSON.stringify(a));
chk(s.calc('Republica Dominicana', 'Ecuador').ok && s.calc('Ecuador', 'Colombia').ok, 'pagar DESDE Dominicana, y los demas: normal');
chk(paisesIA(s) === 'Colombia,Ecuador' && s.r.cuentas.length === 3, 'la IA no recibe la cuenta de Chile (el resto del bot la sigue reconociendo)', paisesIA(s));
chk(/Chile: SOLO ENVIAMOS/.test(s.r.monedasHoyTexto) && /República Dominicana: SOLO RECIBIMOS/.test(s.r.monedasHoyTexto) && !/Colombia/.test(sinSi(s)), 'se lo explica a la IA', s.r.monedasHoyTexto);
const col = correr({ Colombia: { e: 'si', solo: 'envio' } }, { tel: '573000000001' }).r.clienteContexto;
chk(/HOY NO RECIBIMOS desde Colombia/.test(col) && !/un asesor se la pasa/.test(col), 'cliente con numero de Colombia: no le ofrece esa cuenta', col);

console.log('=== no hay ===');
const n = correr({ Venezuela: { e: 'no' }, Chile: { e: 'agotado' } }), v = n.calc('Ecuador', 'Venezuela');
chk(v.ok && /esperando moneda/.test(v.aviso) && /ya no hay/.test(n.calc('Ecuador', 'Chile').aviso), 'cotiza y avisa que ahorita no hay', JSON.stringify(v));
chk(!n.calc('Venezuela', 'Ecuador').aviso && !n.calc('Ecuador', 'Efectivo Venezuela Zulia').aviso, 'pagar desde Venezuela y el efectivo: sin aviso');
chk(/De momento no tenemos bolívares, pero sí tendremos/.test(n.r.monedasHoyTexto) && paisesIA(n) === 'Chile,Colombia,Ecuador', 'se lo explica a la IA y las cuentas siguen');

console.log('=== columna "País activo" de la hoja (Kelvin, 23/12) ===');
{
  const hoja = o => TASAS.split('\n').map((l, i) => l + ',' + (i ? (o[l.split(',')[0]] || '') : 'País activo')).join('\n');
  const con = (o, m = null, x = {}) => correr(m, Object.assign({ tasas: hoja(o) }, x));
  const igual = con({ Ecuador: 'Sí', Chile: 'SI', Colombia: '' }), antes = correr(null);
  chk(JSON.stringify(igual.r) === JSON.stringify(antes.r) && JSON.stringify(igual.calc('Chile', 'Colombia')) === JSON.stringify(antes.calc('Chile', 'Colombia')), 'todo en Sí o vacío: exactamente como sin la columna');
  const no = con({ Chile: 'No' }), it = p => no.r.lista.find(z => z.Pais === p);
  chk([no.calc('Chile', 'Colombia'), no.calc('Ecuador', 'Chile')].every(c => !c.ok && /Por ahora Chile no está disponible/.test(c.error) && !/\d/.test(c.error)), 'Chile en No: la calculadora no cotiza ni desde ni hacia');
  chk(it('Chile').Envio === 'N/D' && it('Chile').Recibo === 'N/D' && it('Colombia').Envio !== 'N/D' && paisesIA(no) === 'Colombia,Ecuador' && /Chile: NO DISPONIBLE POR AHORA/.test(no.r.monedasHoyTexto) && no.calc('Ecuador', 'Colombia').ok, '   ...sin tasa ni cuenta en la IA, y los demás normales', no.r.monedasHoyTexto);
  const e = con({ Chile: 'Solo envío', 'Republica Dominicana': 'solo recibir' });
  chk(!e.calc('Chile', 'Colombia').ok && e.calc('Ecuador', 'Chile').ok && !e.calc('Ecuador', 'Republica Dominicana').ok && e.calc('Republica Dominicana', 'Ecuador').ok && paisesIA(e) === 'Colombia,Ecuador', 'Solo envío y Solo recibir');
  chk(!con({ Chile: 'No' }, { Chile: { e: 'si' } }).calc('Ecuador', 'Chile').ok, 'la hoja en No manda sobre "si hay Chile" del grupo');
  chk(!con({ Chile: 'Solo envío' }, { Chile: { e: 'si', solo: 'recibo' } }).calc('Ecuador', 'Chile').ok, 'hoja solo envío + grupo solo recibir: no queda ningún lado');
  chk(!con({ Chile: 'Sí' }, { Chile: { e: 'si', solo: 'envio' } }).calc('Chile', 'Ecuador').ok, 'la hoja en Sí no borra lo que dijo el grupo hoy');
  const ev = con({ 'Efectivo Venezuela-Zulia': 'No' });
  chk(!ev.calc('Ecuador', 'Efectivo Venezuela Zulia').ok && ev.calc('Ecuador', 'Venezuela').ok && !ev.r.hayEfectivoVe && /EFECTIVO \(dolares\) EN VENEZUELA: NO DISPONIBLE/.test(ev.r.monedasHoyTexto), 'el efectivo se apaga por ciudad, sin tocar los bolívares', ev.r.monedasHoyTexto);
  chk(/HOY NO RECIBIMOS desde Colombia/.test(con({ Colombia: 'No' }, null, { tel: '573000000001' }).r.clienteContexto), 'cliente con número de Colombia y Colombia en No: no le ofrece esa cuenta');
}

const prompt = nodo('AI Agent').parameters.options.systemMessage;
chk(prompt.includes('json.monedasHoyTexto') && prompt.includes('json.cuentasIA ||'), 'el texto de la IA lo trae');
console.log(f ? 'FALLARON ' + f : 'TODO OK'); process.exit(f ? 1 : 0);
