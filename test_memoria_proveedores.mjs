
const _strip = s => s ? String(s).replace(/^\d+[\w\.]*\s*/, '') : '';
const _findNode = (nodes, n) => (nodes || []).find(x => x.name === n || _strip(x.name) === _strip(n));
const _getConn = (conns, n) => {
  if (!conns) return null;
  const k = Object.keys(conns).find(x => x === n || _strip(x) === _strip(n));
  return k ? Reflect.get(conns, k) : null;
};
// Prueba el CICLO COMPLETO de la memoria de proveedores, ejecutando el codigo REAL de los nodos
// tal como quedo en el JSON del workflow, contra los mensajes REALES de Kelvin (25/08 - 07/09).
//
// Lo que se comprueba:
//   1. Kelvin manda el mensaje CON el nombre puesto a mano  -> el bot aprende la forma
//   2. Otro dia manda el MISMO proveedor SIN nombre         -> el bot lo reconoce solo
//   3. No confunde un proveedor con otro

import { readFileSync } from 'fs';

// Set CURADO y fijo. Antes se usaban IDs de ejecucion, pero n8n solo guarda las ultimas 100
// y al purgarse la prueba reventaba.
const msgs = JSON.parse(readFileSync('pruebas/mensajes_proveedores.json', 'utf8'));
const wf = JSON.parse(readFileSync('workflow_tasas_proveedores.json', 'utf8').replace(/^\uFEFF/, ''));
const cod = n => _findNode(wf.nodes, n).parameters.jsCode;

const CSV = 'https://docs.google.com/spreadsheets/d/e/2PACX-1vRwirpun5iWeuc7fc0mvv-nXQl-2ZyJMkOOJbNGLoh9U5qb5Hy9SRKnldeifWHp8a10MC1UK_0DU8co/pub?output=csv';
const csv = await (await fetch(CSV + '&n=' + Date.now())).text();
const txt = clave => {
  const m = msgs.find(x => x.clave === clave);
  if (!m) throw new Error('falta el mensaje de prueba: ' + clave);
  return m.texto;
};

// --- Ejecuta "Interpretar Mensaje" con una memoria de proveedores dada ---
function interpretar(textoMsg, memoria) {
  const $ = (n) => {
    const uno = (j) => ({ first: () => ({ json: j }), all: () => [{ json: j }] });
    if (n === 'Telegram Trigger' || _strip(n) === 'Telegram Trigger')       return uno({ message: { text: textoMsg, chat: { id: 627887509 } } });
    if (n === 'Redis Leer Pendiente' || _strip(n) === 'Redis Leer Pendiente')   return uno({ pendienteRaw: '' });
    if (n === 'Redis Leer Proveedores' || _strip(n) === 'Redis Leer Proveedores') return uno({ provFormatos: JSON.stringify(memoria) });
    if (n === 'Leer Paises' || _strip(n) === 'Leer Paises')            return uno({ data: csv });
    if (n === 'Combinar Mensajes' || _strip(n) === 'Combinar Mensajes')      return uno({ textoFinal: textoMsg, mensajes: [textoMsg] });
    return uno({});
  };
  return new Function('$', cod('Interpretar Mensaje'))($);
}

// --- Ejecuta "Armar Borrador IA" simulando la respuesta de OpenAI ---
function aprender(itemsIM, respuestasIA, memoria) {
  const items = respuestasIA.map(r => ({ json: { choices: [{ message: { content: JSON.stringify(r) } }] } }));
  const $ = (n) => {
    if (n === 'Interpretar Mensaje' || _strip(n) === 'Interpretar Mensaje')    return { first: () => itemsIM[0], all: () => itemsIM };
    if (n === 'Leer Paises' || _strip(n) === 'Leer Paises')            return { first: () => ({ json: { data: csv } }) };
    if (n === 'Redis Leer Proveedores' || _strip(n) === 'Redis Leer Proveedores') return { first: () => ({ json: { provFormatos: JSON.stringify(memoria) } }) };
    return { first: () => ({ json: {} }), all: () => [] };
  };
  const $input = { all: () => items };
  return new Function('$', '$json', '$input', cod('Armar Borrador IA'))($, items[0].json, $input)[0].json;
}

let fallos = 0;
const chk = (ok, etiqueta, detalle) => {
  if (!ok) fallos++;
  console.log(`  ${ok ? 'OK   ' : 'FALLO'} ${etiqueta.padEnd(52)} ${detalle}`);
};

// ================== PASO 1: aprende de los mensajes etiquetados del 28/08 ==================
console.log('=== PASO 1: Kelvin pone el nombre a mano (28/08) -> el bot aprende la forma ===');
let memoria = [];
for (const [id, nombreEsperado] of [['unicambios1', 'UNICAMBIOS'], ['miguelacho1', 'MIGUELACHO'], ['solano1', 'SOLANO']]) {
  const its = interpretar(txt(id), memoria);
  const salida = aprender(its, [{ proveedores: [{ nombre: nombreEsperado, filas: [{ pais: 'México', envio: 16.2, recibo: 18.1 }] }] }], memoria);
  memoria = JSON.parse(salida.provFormatosJson);
  const guardado = memoria.find(p => p.nombre === nombreEsperado);
  chk(!!guardado && guardado.palabras.length >= 3, `aprende "${nombreEsperado}"`,
      guardado ? `${guardado.palabras.length} palabras: ${guardado.palabras.slice(0, 5).join(', ')}...` : 'NO SE GUARDO');
}

console.log('');
console.log(`  Memoria: ${memoria.length} proveedores -> ${memoria.map(p => p.nombre).join(', ')}`);

// ================== PASO 2: otros dias SIN nombre -> debe reconocerlos ==================
console.log('');
console.log('=== PASO 2: otros dias, SIN escribir el nombre -> lo reconoce solo? ===');
const casos = [
  ['unicambios2', 'UNICAMBIOS', 'otro dia'],
  ['miguelacho2', 'MIGUELACHO', 'otro dia'],
  ['solano2',     'SOLANO',     'otro dia']
];
for (const [id, esperado, fecha] of casos) {
  const its = interpretar(txt(id), memoria);
  const it = its[0].json;
  const l1 = (txt(id).split('\n').find(l => l.trim()) || '').trim().slice(0, 22);
  chk(it.accion === 'ia' && it.nombreConocido === esperado, `${fecha} "${l1}"`,
      `-> ${it.nombreConocido || '(no reconocido)'}`);
}

// ================== PASO 3: no debe confundirse ==================
console.log('');
console.log('=== PASO 3: los que NO debe asociar a ningun proveedor conocido ===');
for (const [id, quees, esp] of [['elite1', 'Grupo Elite (firma fija)', 'ELITE'], ['cortoKelvin1', 'formato corto de Kelvin', ''], ['caballo1', 'Caballo (firma fija)', 'CABALLO']]) {
  const its = interpretar(txt(id), memoria);
  const it = its[0].json;
  chk((it.nombreConocido || '') === esp, quees, `-> ${it.nombreConocido || 'ninguno (correcto)'}`);
}

// ================== PASO 4: "si" sin nada pendiente ==================
console.log('');
console.log('=== PASO 4: decir "Si" cuando ya no hay nada pendiente (el bug de estos dias) ===');
for (const t of ['Si', 'si', 'No', 'dale']) {
  const r = interpretar(t, memoria)[0].json;
  chk(r.accion === 'sinPendiente', `"${t}" sin pendiente`, `-> accion=${r.accion}`);
}

// ================== PASO 5: regla automatica de Jesus (Venezuela, recibo = envio + 20) ==================
console.log('');
console.log('=== PASO 5: Jesus manda solo el envio -> el recibo debe salir +20 ===');
const jesus = (envio) => aprender(
  [{ json: { chatId: '627887509', textoOriginal: `Jesus\nVenezuela\n\n${envio}` } }],
  [{ proveedores: [{ nombre: 'Jesus', filas: [{ pais: 'Venezuela', envio, recibo: null }] }] }],
  []
);
for (const [envio, esperado] of [[955, 975], [950, 970], [960, 980]]) {
  const r = jesus(envio);
  const f = r.filas.find(x => x.Pais === 'Venezuela');
  const ok = f && f['Tasa Envio'] === envio && f['Tasa Recibo'] === esperado;
  chk(ok, `Jesus manda ${envio}`, `-> envio ${f?.['Tasa Envio']}, recibo ${f?.['Tasa Recibo']} (esperado ${esperado})`);
}
// Debe avisar que fue calculado, y el borrador debe traer los dos numeros
const rj = jesus(955);
chk(/calculado: envio \+20/.test(rj.resumen), 'avisa que el recibo es calculado', '-> ' + (rj.resumen.split('\n')[2] || '').trim());
chk(/ENVIO[\s\S]*Venezuela 955[\s\S]*RECIBIR[\s\S]*Venezuela 975/.test(rj.borrador), 'el borrador trae envio y recibo', '-> ' + rj.borrador);

// Si Jesus SI manda el recibo, no se debe tocar
const rj2 = aprender(
  [{ json: { chatId: '627887509', textoOriginal: 'Jesus\nVenezuela\n955 990' } }],
  [{ proveedores: [{ nombre: 'Jesus', filas: [{ pais: 'Venezuela', envio: 955, recibo: 990 }] }] }], []);
const f2 = rj2.filas.find(x => x.Pais === 'Venezuela');
chk(f2 && f2['Tasa Recibo'] === 990, 'si Jesus manda recibo, se respeta', `-> recibo ${f2?.['Tasa Recibo']}`);

// La regla NO debe aplicar a otro proveedor ni a otro pais
const otro = aprender(
  [{ json: { chatId: '627887509', textoOriginal: 'Caballo\nVenezuela\n955' } }],
  [{ proveedores: [{ nombre: 'Caballo', filas: [{ pais: 'Venezuela', envio: 955, recibo: null }] }] }], []);
const fo = otro.filas.find(x => x.Pais === 'Venezuela');
chk(fo && fo['Tasa Recibo'] === undefined, 'otro proveedor NO recibe el +20', `-> recibo ${fo?.['Tasa Recibo'] ?? '(ninguno, correcto)'}`);

const otroPais = aprender(
  [{ json: { chatId: '627887509', textoOriginal: 'Jesus\nColombia\n3060' } }],
  [{ proveedores: [{ nombre: 'Jesus', filas: [{ pais: 'Colombia', envio: 3060, recibo: null }] }] }], []);
const fp = otroPais.filas.find(x => x.Pais === 'Colombia');
chk(fp && fp['Tasa Recibo'] === undefined, 'Jesus en otro pais NO recibe el +20', `-> recibo ${fp?.['Tasa Recibo'] ?? '(ninguno, correcto)'}`);

// ============ PASO 6: Jesus manda SOLO el numero, sin decir el pais (caso real 07/09) ============
console.log('');
console.log('=== PASO 6: Jesus no escribe "Venezuela", solo el numero ===');

// 6a) Por el parser normal (sin gastar IA): "Jesus" + numero suelto
const porParser = (texto) => {
  const r = interpretar(texto, memoria)[0].json;
  const f = (r.filas || []).find(x => x.Pais === 'Venezuela');
  return { accion: r.accion, envio: f && f['Tasa Envio'], recibo: f && f['Tasa Recibo'], resumen: r.resumen };
};
for (const [texto, etiqueta] of [
  ['Jesus\n\n\n955', 'bloque "Jesus" + 955 (como llega de Telegram)'],
  ['jesus 955',      'una linea: jesus 955'],
  ['Jesus\n955',     'dos lineas'],
]) {
  const r = porParser(texto);
  chk(r.envio === 955 && r.recibo === 975, etiqueta, `-> envio ${r.envio}, recibo ${r.recibo}`);
}
// Debe avisar que el recibo lo calculo el
const av = porParser('jesus 955');
chk(/calculado: envio \+20/.test(av.resumen || ''), 'avisa que lo calculo', '-> ' + (av.resumen || '').trim());

// Si manda los dos numeros, se respetan
const dos = porParser('jesus 955 990');
chk(dos.envio === 955 && dos.recibo === 990, 'si manda los dos numeros, los respeta', `-> envio ${dos.envio}, recibo ${dos.recibo}`);

// 6b) Por la rama de IA: la IA devuelve filas VACIAS (no sabe el pais) y el codigo lo resuelve
const iaVacia = aprender(
  [{ json: { chatId: '627887509', textoOriginal: 'Jesus\n\n\n955' } }],
  [{ proveedores: [{ nombre: 'Jesus', filas: [] }] }], []);
const fv = (iaVacia.filas || []).find(x => x.Pais === 'Venezuela');
chk(fv && fv['Tasa Envio'] === 955 && fv['Tasa Recibo'] === 975,
    'rama IA: filas vacias -> se arma sola', `-> ${fv ? `envio ${fv['Tasa Envio']}, recibo ${fv['Tasa Recibo']}` : 'NADA'}`);

// Y que el bloque "Colombia / 3100 / 3130" (numeros sueltos) tambien funcione
const colSueltos = interpretar('Colombia\n3100\n3130', memoria)[0].json;
const fc = (colSueltos.filas || []).find(x => x.Pais === 'Colombia');
chk(fc && fc['Tasa Envio'] === 3100 && fc['Tasa Recibo'] === 3130,
    'numeros sueltos en bloque: Colombia/3100/3130', `-> envio ${fc?.['Tasa Envio']}, recibo ${fc?.['Tasa Recibo']}`);

// La fila que se escribe en el Sheet NO debe traer campos de mas
const filaLimpia = Object.keys((porParser('jesus 955'), interpretar('jesus 955', memoria)[0].json.filas[0]));
chk(filaLimpia.every(k => ['Pais','Tasa Envio','Tasa Recibo'].includes(k)),
    'la fila del Sheet no trae campos extra', '-> ' + filaLimpia.join(', '));

// ====== PASO 7: el nombre que pone Kelvin le gana al titulo del mensaje (caso Solano 23/09) ======
// Solano manda un mensaje titulado "*ACTIVOS X PERU*". La IA leia ese titulo y ese nombre le ganaba
// al que Kelvin le puso, asi que nunca se quedaba "Solano".
console.log('');
console.log('=== PASO 7: "Solano" debe ganarle al titulo "ACTIVOS X PERU" ===');
const textoSolano = txt('solano1');
const conEtiqueta = 'Solano\n\n' + textoSolano;

// a) Kelvin escribe "Solano" arriba -> ese nombre manda, aunque la IA lea el titulo
const its1 = interpretar(conEtiqueta, []);
chk(its1[0].json.nombrePuesto === 'Solano', 'detecta el nombre escrito a mano', `-> "${its1[0].json.nombrePuesto}"`);
const r1 = aprender(its1, [{ proveedores: [{ nombre: 'ACTIVOS X PERÚ', filas: [{ pais: 'Perú', envio: 3.33, recibo: 3.41 }] }] }], []);
chk(r1.proveedores.includes('SOLANO'), 'el resumen dice Solano, no el titulo', `-> ${r1.proveedores.join(', ')}`);

// b) Se aprende "Solano" para ese formato
const memSolano = JSON.parse(r1.provFormatosJson);
chk(memSolano.some(p => p.nombre === 'SOLANO'), 'se aprende como "Solano"', `-> ${memSolano.map(p => p.nombre).join(', ')}`);

// c) Otro dia SIN escribir el nombre: debe seguir diciendo Solano, no el titulo
const its2 = interpretar(txt('solano2'), memSolano);
chk(its2[0].json.nombreConocido === 'SOLANO', 'otro dia lo sigue llamando Solano', `-> "${its2[0].json.nombreConocido}"`);
const r2 = aprender(its2, [{ proveedores: [{ nombre: 'ACTIVOS X PERÚ', filas: [{ pais: 'Perú', envio: 3.34, recibo: 3.42 }] }] }], memSolano);
chk(r2.proveedores.includes('SOLANO') && !r2.proveedores.includes('ACTIVOS X PERÚ'),
    'el titulo ya no le gana', `-> ${r2.proveedores.join(', ')}`);

// d) Los saludos y encabezados NO son nombres
for (const [t, etiqueta] of [
  [txt('unicambios1'), '"Buen dia" no es un nombre'],
  [txt('caballo1'),    '"Actualizacion" no es un nombre'],
  [txt('elite1'),      'un titulo con asteriscos/emoji no es etiqueta'],
]) {
  const it = interpretar(t, [])[0].json;
  chk(!it.nombrePuesto, etiqueta, `-> nombrePuesto="${it.nombrePuesto || '(ninguno, correcto)'}"`);
}
// Pero "Proveedor: Caballo" si
const conPref = interpretar('Proveedor: Caballo\n\n' + txt('caballo1'), [])[0].json;
chk(conPref.nombrePuesto === 'Caballo', '"Proveedor: Caballo" si se detecta', `-> "${conPref.nombrePuesto}"`);

console.log('');
console.log(fallos ? `❌ ${fallos} fallaron` : '✅ Todas las pruebas pasaron');
