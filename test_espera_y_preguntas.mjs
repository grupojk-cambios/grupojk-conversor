// 28/12 (pedido de Kelvin): 1) si el cliente SOLO saluda, el bot espera 60 s; 2) si manda el deposito y ademas pregunta la tasa ("la Taza"),
// se le contesta; 3) "Listo, recibido!" solo sale con el pedido completo. Datos INVENTADOS. Correr con:  node test_espera_y_preguntas.mjs
import { readFileSync } from 'fs';
const lee = f => JSON.parse(readFileSync(f, 'utf8').replace(/^\uFEFF/, ''));
const ia = lee('workflow_ia_atencion.json'), deb = lee('workflow_debounce_admin.json');
const nodo = (w, n) => w.nodes.find(x => x.name === n);
let f = 0; const chk = (c, t, d = '') => { if (!c) f++; console.log('  ' + (c ? 'OK   ' : 'FALLO') + ' ' + t + (c ? '' : ' -> ' + d)); };

console.log('=== la espera ===');
const espera = texto => new Function('$json', '$', nodo(deb, 'Prep Debounce').parameters.jsCode)({ texto },
  () => ({ item: { json: {} }, first: () => ({ json: { body: { data: { key: { remoteJid: '593900000000@s.whatsapp.net', id: 'ID1' } } } } }) }))[0].json.espera;
for (const t of ['Hola Buenas tardes', 'hola', 'Buenas', 'Buen día', 'Holaaa buenos dias!! 👋', 'Buenas noches amigo', 'Hola, ¿cómo estás?', 'Holis', 'Buenas tardes, Dios le bendiga', 'Ola buena tarde']) chk(espera(t) === 60, '"' + t + '" -> 60 s', espera(t));
for (const t of ['Me ayuda con un deposito de $16', 'Hola, a cuanto esta la taza?', 'Buenas tardes, me pasa la cuenta', 'ok', 'gracias', 'cómo estás la tasa', 'Bien', 'Hola 50$ a Colombia', '👍']) chk(espera(t) === 30, '"' + t + '" -> 30 s', espera(t));
chk(espera('[El cliente envio un COMPROBANTE de pago. Datos leidos: Monto: $16]') === 100, 'el comprobante sigue en 100 s');

const ABIERTO = Date.parse('2026-11-20T19:00:00Z'), CERRADO = Date.parse('2026-11-21T04:00:00Z');
const CUENTAS = [{ Pais: 'Ecuador', Metodo: 'Pichincha', Datos: '*CUENTA AUTORIZADA USD*\n1) 2200000001\n*Titular Empresa*' }];
const revisar = (textos, op, ahora = ABIERTO, filas = []) => {
  const real = Date.now; Date.now = () => ahora;
  try {
    const mensajes = textos.map((texto, i) => ({ id: 'M' + i, texto }));
    const $ = n => {
      if (n === 'Code in JavaScript') return { first: () => ({ json: { cuentas: CUENTAS, modo: 'detal', sessionId: 'x' } }) };
      if (n === 'Cuando lo Llama el Bot') return { first: () => ({ json: { mensajes } }) };
      if (n === 'Redis Leer Operacion') return { first: () => ({ json: { operacion: op ? JSON.stringify(op) : null } }) };
      if (n === 'Consultar Operaciones WhatsApp') return { all: () => filas.map(json => ({ json })), first: () => ({ json: filas[0] || {} }) };
      throw new Error('nodo inesperado: ' + n);
    };
    return new Function('$', nodo(ia, 'Revisar Operacion').parameters.jsCode)($)[0].json;
  } finally { Date.now = real; }
};
const FOTO = '[El cliente envio un COMPROBANTE de pago. Datos leidos: Monto: $16.00, Banco: Pichincha, Fecha: nov 20, 2026, Numero de transaccion: 77770001]';
const CTA = 'Pago movil\n0102\n04120000000\nV 11111111\nAna Prueba';
const corre = (n, json, ro) => new Function('$input', '$', nodo(ia, n).parameters.jsCode)({ first: () => ({ json }) }, () => ({ first: () => ({ json: ro }) }))[0].json;
const fin = (output, ro, extra = { recalcular: false }) => corre('Respuesta Final', { output, ...extra }, ro).output;
const LISTO = 'Listo, recibido! Procesamos tu remesa enseguida ✅';

console.log('=== el deposito y ademas una pregunta ===');
const sin = revisar([FOTO, CTA]);
chk(sin.estadoOperacion === 'completo' && !sin.preguntaCliente && /Responde SOLO: "Listo, recibido!/.test(sin.notaIA), 'sin pregunta: igual que siempre', sin.notaIA);
for (const t of ['En cuanto esta la Taza', 'a como esta la tasa hoy', 'cuanto me llega?', 'Cuánto recibe', 'a cuanto esta el bolivar', 'cuantos bs son', 'que tasa me das', 'cuanto llegaria en bs']){
  const r = revisar([FOTO, CTA, t]);
  chk(r.estadoOperacion === 'completo' && (r.preguntaCliente || {}).tipo === 'tasa' && /Contesta PRIMERO eso.*calculadora_remesas/.test(r.notaIA) && r.notaIA.includes('"' + LISTO + '"') && !/Responde SOLO/.test(r.notaIA), '"' + t + '": primero la tasa', r.estadoOperacion + r.notaIA);
}
const r = revisar([FOTO, CTA, 'En cuanto esta la Taza']);
chk(/\$16, direccion "directa"/.test(r.notaIA) && /Pago movil/.test(r.notaIA) && r.textoAprobar && r.idImagen === 'M0', 'con el monto y la cuenta de ese deposito, y pasa al grupo igual', r.notaIA);
const d = revisar([FOTO, CTA, 'cuanto tarda en llegar?']);
chk((d.preguntaCliente || {}).tipo === 'cuando' && /Ya queda en proceso/.test(d.notaIA) && !/calculadora/.test(d.notaIA), '"cuanto tarda": en proceso, sin calcular', d.notaIA);
for (const t of ['cuando este listo me avisa', 'Gracias', 'porfa', 'esa es la cuenta', 'apenas llegue me confirma']) chk(!revisar([FOTO, CTA, t]).preguntaCliente, '"' + t + '" no es pregunta de tasa ni de tiempo');
const n = revisar([FOTO, CTA, 'a cuanto la taza'], null, CERRADO);
chk(n.enEspera && /Contesta PRIMERO/.test(n.notaIA) && /DESPUES.*"Recibido ✅ Se procesa/.test(n.notaIA), 'cerrados: la tasa y cuando se procesa', n.notaIA);
chk(corre('Revisar Precio', { output: 'Te llegan 13.600 Bs. Tasa: 850.00 VES\n' + LISTO }, r).recalcular === true, 'la tasa sin calcular: se rehace');
chk(corre('Revisar Precio', { output: LISTO }, sin).recalcular === false, 'la confirmacion sola no se rehace');
const buena = 'Por $16 llegan 13600.00 VES. Tasa: 850.00 VES\n' + LISTO;
chk(fin(buena, r) === buena, 'respuesta buena: sale igual');
chk(fin('Por $16 llegan 13600.00 VES. Tasa: 850.00 VES', r).endsWith('\n' + LISTO), 'si la IA olvida confirmar, se agrega');
const mala = fin('Tasa: 850.00 VES', r, {});
chk(/asesor te confirma el precio/.test(mala) && mala.endsWith(LISTO) && !/850/.test(mala), 'si no se pudo calcular: un asesor y la confirmacion', mala);
const partes = new Function('$json', '$', nodo(ia, 'Separar Respuesta').parameters.jsCode)({ output: buena }, () => ({ first: () => ({ json: {} }) }));
chk(partes.length === 2 && partes[1].json.output === LISTO, 'salen dos mensajes: el precio y la confirmacion', JSON.stringify(partes));

console.log('=== "Listo, recibido!" solo con el pedido completo ===');
chk(fin(LISTO, sin) === LISTO, 'completo: sale igual');
const nada = revisar(['Me ayudas con un envio']);
chk(/captura del depósito y los datos de la cuenta/.test(fin(LISTO, nada)), 'sin nada: pide las dos cosas', fin(LISTO, nada));
chk(/captura/.test(fin(LISTO, revisar([CTA]))) && !/recibido!/.test(fin(LISTO, revisar([CTA]))), 'solo la cuenta: pide la captura', fin(LISTO, revisar([CTA])));
chk(/cuenta destino/.test(fin(LISTO, revisar([FOTO]))), 'solo la captura: pide la cuenta', fin(LISTO, revisar([FOTO])));
const fila = estado => [{ id: 1, estado, creado: new Date(ABIERTO - 3600000).toISOString(), monto_deposito: 16, id_msg_captura: 'Z', cuentas: [] }];
const va = revisar(['Me ayudas porfa'], null, ABIERTO, fila('en_proceso'));
chk(/EN PROCESO/.test(va.contextoOperaciones) && /ya está en proceso/.test(fin('Procesamos tu remesa enseguida ✅', va)), 'si ya paso al grupo: esta en proceso', va.contextoOperaciones + fin(LISTO, va));
for (const t of ['¿Cuánto vas a enviar?', 'Cuando deposites, procesamos tu envío enseguida 👍', 'Tu envío está en proceso 👍', 'No se tarda mucho, procesamos tu remesa enseguida ✅', 'Listo, pásame la captura porfa.', 'Listo, estamos atentos 👍', 'Sí, ya salió hoy ✅ Te pasé el comprobante por aquí.']) chk(fin(t, nada) === t, 'no se toca: "' + t + '"', fin(t, nada));
chk(!/recibido!/.test(fin('Listo, recibido! No tarda, procesamos tu remesa enseguida ✅', nada)), 'con "recibido" si se cambia, aunque diga que no tarda');
const p = fin('Por 16 USD recibes 13600.00 VES. Tasa: 850.00 VES\n' + LISTO, nada);
chk(/^Por 16 USD.*\n.*captura/.test(p) && !/recibido!/.test(p), 'el precio se queda y se quita la confirmacion', p);
chk(/"taza"/.test(nodo(ia, 'AI Agent').parameters.options.systemMessage), 'el prompt: taza = tasa');
console.log(f ? 'FALLARON ' + f : 'TODO OK'); process.exit(f ? 1 : 0);
