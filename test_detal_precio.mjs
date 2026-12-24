// Ningun precio sale sin pasar por la calculadora en ESE turno (23/12: a una clienta que cambio de Ecuador a EEUU se le repitio el precio viejo).
// Datos inventados. Correr con:  node test_detal_precio.mjs
import { readFileSync } from 'fs';
const wf = JSON.parse(readFileSync('workflow_ia_atencion.json', 'utf8').replace(/^\uFEFF/, ''));
const nodo = n => wf.nodes.find(x => x.name === n);
const correr = (n, json, notaIA = '') => new Function('$input', '$', nodo(n).parameters.jsCode)({ first: () => ({ json }) }, () => ({ first: () => ({ json: { notaIA } }) }))[0].json;
const PASO = [{ action: { tool: 'calculadora_remesas' }, observation: '{}' }];
let f = 0; const chk = (c, t, d = '') => { if (!c) f++; console.log('  ' + (c ? 'OK   ' : 'FALLO') + ' ' + t + (c ? '' : ' -> ' + d)); };
const rec = (output, pasos = [], nota = '') => correr('Revisar Precio', { output, intermediateSteps: pasos }, nota).recalcular;

console.log('=== precio sin calculadora: se rehace ===');
for (const t of ['Hola. Por 200 USD desde Ecuador, el destinatario recibe 174 USD en efectivo en Caracas. Tasa: 0.87 USD.', 'Recibes *341.440 COP* en Colombia', 'La tasa de hoy es 3414.40 COP', '*Tasa:* 985.80 VES',
  'Para que lleguen 100 USD debes enviar 118.424 Bs', 'Le llegarían $180 en Caracas']){
  chk(rec(t) === true, '"' + t.slice(0, 60) + '"'); chk(rec(t, PASO) === false, '   ...con la calculadora: sale igual');
}
console.log('=== lo que no es un precio: no se toca ===');
for (const t of ['¿Desde dónde envías y cuánto? Así te cotizo exacto.', 'Sí, seguimos haciendo envíos 👍 ¿Cuánto vas a enviar?', 'Hoy cerramos a las 7:00 pm 👍', 'Recibí tu comprobante! 🙌 Pásame la cuenta destino',
  '🎄 Ahora está activa la Tasa Especial Navideña sin $1 de comisión 👍', 'La VIP es una tasa preferencial con una comisión fija de $1', 'Por ahora no estamos recibiendo desde Chile, solo enviamos hacia allá 🙏 ¿Desde qué otro país puede enviar?',
  'Te paso la cuenta de Ecuador 👇\n*CUENTA AUTORIZADA USD*\n_Válida solo hoy, miércoles 23 de diciembre_\n000-111\nrecibe 100$', '[SILENCIO]', '']) chk(rec(t) === false, '"' + t.slice(0, 60).replace(/\n/g, ' / ') + '"');
chk(rec('Recibí 100$ y la cuenta que recibe 120$ no cuadra', [], '\n\n[ESTADO DE LA OPERACION: x]') === false, 'con la nota de la operacion, los montos son de esa nota');
// Asi llega de verdad desde n8n cuando la IA no uso la calculadora: sin intermediateSteps (24/12)
chk(correr('Revisar Precio', { output: 'Para que lleguen 200 USD en efectivo a Caracas debes enviar 229.89 USD por Zelle. Tasa: 0.87 USD' }).recalcular === true, 'sin el dato de la calculadora: no calculo, se rehace');
chk(correr('Revisar Precio', { output: '¿Cuánto vas a enviar?' }).recalcular === false, 'sin el dato y sin precio: sale igual');

console.log('=== lo que le llega al cliente ===');
const fin = j => correr('Respuesta Final', j);
chk(JSON.stringify(fin({ output: 'Hola 👋', intermediateSteps: [], recalcular: false, sessionId: 'x' })) === '{"output":"Hola 👋","sessionId":"x"}', 'primera respuesta buena: pasa igual');
chk(fin({ output: 'Recibe 178 USD. Tasa: 0.89 USD', intermediateSteps: PASO }).output === 'Recibe 178 USD. Tasa: 0.89 USD', 'la segunda si calculo: sale esa');
chk(fin({ output: '¿Desde qué país envías?' }).output === '¿Desde qué país envías?', 'la segunda pregunta sin traer el dato: sale esa');
chk(fin({ output: '¿Desde qué país envías?', intermediateSteps: [] }).output === '¿Desde qué país envías?', 'la segunda pregunta lo que falta: sale esa');
for (const [t, j] of [['otra vez sin calcular', { output: 'Tasa: 0.87 USD', intermediateSteps: [] }], ['otra vez sin calcular (sin el dato)', { output: 'Tasa: 0.87 USD' }], ['fallo la IA', { error: 'x' }]]){
  const o = fin(j).output; chk(/asesor/.test(o) && !/\d/.test(o), t + ': un asesor le confirma (sin numeros)', o);
}
console.log('=== efectivo Venezuela: lo que debe llegar, en multiplos de 10 ===');
{
  const P = (nombre, codigo, extra) => Object.assign({ nombre, codigo, moneda: 'x', tasaProveedorEnvio: 1, margenEnvio: 5, tasaProveedorRecibo: 1, margenRecibo: 5 }, extra);
  const paisesData = [P('Ecuador', 'USD'), P('Zelle', 'USD', { crucesEspeciales: 'Efectivo Venezuela 11' }), P('Colombia', 'COP', { tasaProveedorEnvio: 3600, tasaProveedorRecibo: 3700 }),
    P('Venezuela', 'VES', { tasaProveedorEnvio: 1000, tasaProveedorRecibo: 1100 }), P('Caracas-Efectivo Venezuela', 'USD')];
  const calc = (o, d, monto, direccion) => JSON.parse(new Function('query', '$getWorkflowStaticData', nodo('Calculadora de Conversion').parameters.jsCode)({ pais_origen: o, pais_destino: d, monto, direccion, modo: 'detal' }, () => ({ paisesData })));
  const CCS = 'Efectivo Venezuela Caracas';
  let r = calc('Zelle', CCS, 200, 'inversa'); chk(r.ok && r.resultado === 222, 'que lleguen 200: envia 222 (200 + 11%)', JSON.stringify(r));
  r = calc('Zelle', CCS, 205, 'inversa'); chk(/205 USD NO se puede/.test(r.explicacion) && /200 USD en efectivo debe enviar 222\.00/.test(r.explicacion) && /210 USD en efectivo debe enviar 233\.10/.test(r.explicacion), 'que lleguen 205: ofrece 200 o 210', r.explicacion);
  r = calc('Zelle', CCS, 200, 'directa'); chk(r.resultado === 180 && !/178/.test(JSON.stringify(r)) && /180 USD en efectivo debe enviar 199\.80/.test(r.explicacion) && /190 USD en efectivo debe enviar 210\.90/.test(r.explicacion), 'envia 200: le alcanza para 180, nunca 178', JSON.stringify(r));
  chk(/NO aclaro que 200\$ es lo que el envia.*200 USD en efectivo debe enviar 222\.00/.test(r.explicacion), '   ...y si no lo aclaro, la cuenta de que lleguen 200');
  r = calc('Zelle', CCS, 5, 'directa'); chk(/no alcanza para el minimo; para que reciban 10 USD/.test(r.explicacion), 'envia 5: no alcanza', r.explicacion);
  r = calc('Colombia', CCS, 500000, 'directa'); chk(r.ok && r.resultado % 10 === 0 && r.resultado > 0 && !/ATENCION: si el cliente NO aclaro/.test(r.explicacion), 'pesos colombianos: el monto es lo que envia', JSON.stringify(r));
  r = calc('Zelle', 'Venezuela', 205, 'directa'); chk(r.ok && !/multiplos/.test(r.explicacion), 'a bolivares: como siempre');
  r = calc('Zelle', 'Ecuador', 205, 'inversa'); chk(r.ok && !/multiplos/.test(r.explicacion), 'a Ecuador: como siempre');
  chk(/ese monto es lo que debe LLEGAR/.test(nodo('AI Agent').parameters.options.systemMessage) && /SOLO MULTIPLOS DE 10/.test(nodo('AI Agent').parameters.options.systemMessage), 'el prompt lo explica');
}
console.log('=== conexiones ===');
const sale = (n, i = 0, tipo = 'main') => ((wf.connections[n] || {})[tipo] || [])[i]?.map(x => x.node).join() || '';
chk(sale('AI Agent') === 'Detectar Aprobación,Revisar Precio' && sale('¿Precio sin Calcular?', 0) === 'AI Agent Recalcular' && sale('¿Precio sin Calcular?', 1) === 'Respuesta Final' && sale('AI Agent Recalcular') === 'Respuesta Final', 'el camino');
chk(sale('Respuesta Final') === 'Separar Respuesta,Detectar Asesor,Redis Marcar Pregunta', 'al cliente y al aviso solo va la respuesta final');
for (const [n, t] of [['OpenAI Model', 'ai_languageModel'], ['Memoria de Chat', 'ai_memory'], ['Calculadora de Conversion', 'ai_tool']]) chk(sale(n, 0, t) === 'AI Agent,AI Agent Recalcular', n + ' sirve a los dos');
const A = nodo('AI Agent').parameters, R = nodo('AI Agent Recalcular').parameters;
chk(A.options.returnIntermediateSteps === true && JSON.stringify(A.options) === JSON.stringify(R.options), 'las mismas reglas, y dicen si se uso la calculadora');
const ev = new Function('$', 'return ' + R.text.replace(/^=\{\{|\}\}$/g, '')), txt = ev(n => ({ first: () => ({ json: n === 'Revisar Operacion' ? { notaIA: '' } : { mensajeCombinado: '200$ EEUU a Venezuela' } }) }));
chk(/^200\$ EEUU a Venezuela\n\n\[AVISO DEL SISTEMA: .*calculadora_remesas/.test(txt), 'a la segunda se le pasa el mensaje y el aviso', txt);
chk(/EEUU", "USA" o "Estados Unidos" como origen = pais_origen "Zelle"/.test(A.options.systemMessage), 'el prompt: el origen es lo ultimo que dijo el cliente');
console.log(f ? 'FALLARON ' + f : 'TODO OK'); process.exit(f ? 1 : 0);
