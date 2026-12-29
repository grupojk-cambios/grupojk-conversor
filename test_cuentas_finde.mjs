
const _strip = s => s ? String(s).replace(/^\d+[\w\.]*\s*/, '') : '';
const _findNode = (nodes, n) => (nodes || []).find(x => x.name === n || _strip(x.name) === _strip(n));
const _getConn = (conns, n) => {
  if (!conns) return null;
  const k = Object.keys(conns).find(x => x === n || _strip(x) === _strip(n));
  return k ? Reflect.get(conns, k) : null;
};
// Prueba la REGLA DE FIN DE SEMANA de las cuentas de Ecuador, con el codigo REAL del nodo
// "Code in JavaScript" del bot de WhatsApp.
//
// Regla pedida por Kelvin (02/11):
//   - Viernes, sabado y domingo: solo cuentas de Banco de Guayaquil o Banco Pichincha.
//   - El domingo se repite EXACTAMENTE la misma cuenta que se dio el sabado.
//   - Lunes a jueves: rotacion normal entre todas.
//   - Solo aplica a Ecuador; los demas paises rotan igual los 7 dias.

import { readFileSync } from 'fs';

const wf = JSON.parse(readFileSync('workflow_ia_atencion.json', 'utf8').replace(/^﻿/, ''));
// 8 semanas como si se trabajara todos los dias: los dias cerrados se prueban en test_cuentas_dias_cerrados.mjs
const codigo = _findNode(wf.nodes, 'Code in JavaScript').parameters.jsCode.replace(/const CIERRES_JK = \[[^\]]*\];/, 'const CIERRES_JK = [];');

const CSV_TASAS = 'https://docs.google.com/spreadsheets/d/e/2PACX-1vRwirpun5iWeuc7fc0mvv-nXQl-2ZyJMkOOJbNGLoh9U5qb5Hy9SRKnldeifWHp8a10MC1UK_0DU8co/pub?output=csv';
const tasas = await (await fetch(CSV_TASAS + '&n=' + Date.now())).text();

// Hoja de cuentas SIMULADA: la real todavia no tiene las de Ecuador cargadas.
const cuentasCSV = [
  'Pais,Metodo,Disponible,Datos,Notas,Tipo',
  'Ecuador,Pichincha,si,"*PICHINCHA Ana*",,',
  'Ecuador,Guayaquil,si,"*GUAYAQUIL Luis*",,',
  'Ecuador,Produbanco,si,"*PRODUBANCO Marta*",,',
  'Ecuador,Pacifico,si,"*PACIFICO Jose*",,',
  'Ecuador,Pichincha,si,"*PICHINCHA Carlos*",,',
  'Venezuela,Banesco,si,"*BANESCO Yaylib*",,',
  'Venezuela,Banesco,si,"*BANESCO Isabel*",,',
  'Venezuela,Venezuela,si,"*VENEZUELA Yban*",,'
].join('\n');

// Corre el nodo fijando el reloj en una fecha concreta
function correrEnFecha(iso) {
  const real = Date.now;
  Date.now = () => new Date(iso).getTime();
  try {
    const $ = (n) => {
      const uno = (j) => ({ first: () => ({ json: j }), all: () => [{ json: j }] });
      if (n === 'Consultar Tasas' || _strip(n) === 'Consultar Tasas')   return uno({ data: tasas });
      if (n === 'Consultar Cuentas' || _strip(n) === 'Consultar Cuentas') return uno({ data: cuentasCSV });
      if (n === 'Cuando lo Llama el Bot' || _strip(n) === 'Cuando lo Llama el Bot') return uno({ tarifaCargada: 'mayor', body: { data: { key: { remoteJid: '584121112233@s.whatsapp.net' } } } });
      if (n === 'Webhook Evolution API' || _strip(n) === 'Webhook Evolution API') return uno({ body: { data: { key: { remoteJid: '584121112233@s.whatsapp.net' } } } });
      return { first: () => ({ json: {} }), all: () => [] };
    };
    return new Function('$', codigo)($)[0].json;
  } finally { Date.now = real; }
}

// Identifica la cuenta SIN el encabezado ni el sello de fecha que el bot le
// agrega al enviarla: aqui importa cual cuenta toca, no como se presenta.
const nombreCuenta = (r, pais) => {
  const c = (r.cuentas || []).find(x => x.Pais.toLowerCase() === pais);
  if (!c) return '(ninguna)';
  const cuerpo = String(c.Datos || '')
    .split('\n')
    .filter(l => !/^\*CUENTA AUTORIZADA/i.test(l.trim()) && !/^_Válida solo hoy/i.test(l.trim()))
    .join(' ')
    .replace(/\*/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return `${c.Metodo} — ${cuerpo}`;
};

let fallos = 0;
const chk = (ok, etiqueta, detalle) => {
  if (!ok) fallos++;
  console.log(`  ${ok ? 'OK   ' : 'FALLO'} ${etiqueta.padEnd(42)} ${detalle}`);
};

// Semana completa. 2026-11-02 es LUNES (hora Ecuador: se usa mediodia para no caer en el borde)
const semana = [
  ['2026-11-02T17:00:00Z', 'lunes'],
  ['2026-11-03T17:00:00Z', 'martes'],
  ['2026-11-04T17:00:00Z', 'miercoles'],
  ['2026-11-05T17:00:00Z', 'jueves'],
  ['2026-11-06T17:00:00Z', 'viernes'],
  ['2026-11-07T17:00:00Z', 'sabado'],
  ['2026-11-08T17:00:00Z', 'domingo']
];

console.log('=== Cuenta de ECUADOR dia por dia ===');
const porDia = {};
for (const [iso, dia] of semana) {
  const r = correrEnFecha(iso);
  porDia[dia] = nombreCuenta(r, 'ecuador');
  console.log(`  ${dia.padEnd(10)} ${porDia[dia]}`);
}

console.log('');
console.log('=== Verificacion ===');
const esFindeOk = (s) => /pichincha|guayaquil/i.test(s);
for (const dia of ['viernes', 'sabado', 'domingo']) {
  chk(esFindeOk(porDia[dia]), `${dia}: solo Guayaquil o Pichincha`, `-> ${porDia[dia]}`);
}
chk(porDia.domingo === porDia.sabado, 'domingo repite la MISMA del sabado',
    `-> sab: ${porDia.sabado}  |  dom: ${porDia.domingo}`);

// De lunes a jueves debe poder salir cualquier banco (no estar restringido)
const entreSemana = ['lunes', 'martes', 'miercoles', 'jueves'].map(d => porDia[d]);
chk(entreSemana.some(s => !esFindeOk(s)), 'entre semana SI puede salir otro banco',
    `-> ${entreSemana.join(' | ')}`);

// Venezuela no se ve afectada: debe rotar los 7 dias sin restriccion
console.log('');
console.log('=== Venezuela (no debe cambiar nada) ===');
const ven = semana.map(([iso, dia]) => [dia, nombreCuenta(correrEnFecha(iso), 'venezuela')]);
ven.forEach(([d, c]) => console.log(`  ${d.padEnd(10)} ${c}`));
const venDom = ven.find(v => v[0] === 'domingo')[1];
const venSab = ven.find(v => v[0] === 'sabado')[1];
chk(venDom !== venSab, 'Venezuela el domingo SI rota (no repite)', `-> sab: ${venSab} | dom: ${venDom}`);

// Si no hay ninguna de Guayaquil/Pichincha, Ecuador NO debe entregar cuenta
console.log('');
console.log('=== Si no hay cuentas de esos bancos el fin de semana ===');
const sinFinde = cuentasCSV.split('\n').filter(l => !/Pichincha|Guayaquil/i.test(l)).join('\n');
const realNow = Date.now;
Date.now = () => new Date('2026-11-07T17:00:00Z').getTime();   // sabado
const r2 = (() => {
  const $ = (n) => {
    const uno = (j) => ({ first: () => ({ json: j }), all: () => [{ json: j }] });
    if (n === 'Consultar Tasas' || _strip(n) === 'Consultar Tasas')   return uno({ data: tasas });
    if (n === 'Consultar Cuentas' || _strip(n) === 'Consultar Cuentas') return uno({ data: sinFinde });
    if (n === 'Cuando lo Llama el Bot' || _strip(n) === 'Cuando lo Llama el Bot') return uno({ tarifaCargada: 'mayor', body: { data: { key: { remoteJid: '584121112233@s.whatsapp.net' } } } });
    if (n === 'Webhook Evolution API' || _strip(n) === 'Webhook Evolution API') return uno({ body: { data: { key: { remoteJid: '584121112233@s.whatsapp.net' } } } });
    return { first: () => ({ json: {} }), all: () => [] };
  };
  return new Function('$', codigo)($)[0].json;
})();
Date.now = realNow;
chk(nombreCuenta(r2, 'ecuador') === '(ninguna)', 'no entrega cuenta de Ecuador (mejor que una mala)',
    `-> ${nombreCuenta(r2, 'ecuador')}`);
chk((r2.avisosCuentas || []).length > 0, 'deja el aviso para diagnosticar', `-> ${(r2.avisosCuentas || [])[0] || '(sin aviso)'}`);
chk(nombreCuenta(r2, 'venezuela') !== '(ninguna)', 'Venezuela sigue dando cuenta normal', `-> ${nombreCuenta(r2, 'venezuela')}`);

console.log('');
// ===== REPARTO PAREJO (19/12): desde el lunes 21/12 a todas las cuentas MAYOR de Ecuador les llega su turno =====
// Datos inventados. Lunes a jueves rotan las que NO son de Banco Pichincha ni Banco Guayaquil; viernes y
// sabado (domingo = sabado) solo Banco Pichincha/Guayaquil. La Mutualista Pichincha no entra el fin de semana.
console.log('');
console.log('=== Reparto parejo desde el lunes 21/12 (8 semanas) ===');
const csvParejo = [
  'Pais,Metodo,Disponible,Datos,Notas,Tipo',
  'Ecuador,Pichincha Ahorro,si,"*PICHINCHA Ana*",,MAYOR',
  'Ecuador,Mutualista Pichincha Ahorro,si,"*MUTUALISTA Beto*",,MAYOR',
  'Ecuador,Coop JEP Ahorro,si,"*JEP Carla*",,MAYOR',
  'Ecuador,Guayaquil Ahorro,no,"*GUAYAQUIL Apagada*",,MAYOR',
  'Ecuador,Guayaquil Ahorro,si,"*GUAYAQUIL Dora*",,MAYOR',
  'Ecuador,Pichincha Corriente,si,"*PICHINCHA Eli*",,MAYOR',
  'Ecuador,Coop. 23 de Julio Ahorro,si,"*JULIO Fito*",,MAYOR',
  'Ecuador,Banco del Austro corriente,si,"*AUSTRO Gabi*",,MAYOR',
  'Ecuador,Internacional Ahorro,si,"*INTERNACIONAL Hugo*",,MAYOR',
  'Ecuador,Guayaquil Corriente,si,"*GUAYAQUIL Ines*",,MAYOR',
  'Ecuador,4 bancos Variadas,si,"*DETAL Varias*",,Detal',
  'Venezuela,Banesco,si,"*BANESCO Yaylib*",,'
].join('\n');
function correrCon(csv, iso) {
  const real = Date.now;
  Date.now = () => new Date(iso).getTime();
  try {
    const $ = (n) => {
      const uno = (j) => ({ first: () => ({ json: j }), all: () => [{ json: j }] });
      if (n === 'Consultar Tasas' || _strip(n) === 'Consultar Tasas')   return uno({ data: tasas });
      if (n === 'Consultar Cuentas' || _strip(n) === 'Consultar Cuentas') return uno({ data: csv });
      if (_strip(n) === 'Redis Leer Turno Cuentas') return uno({ turno: '{"corr":{"2026-12-29":0}}' });   // el turno sin ningun dia repetido (29/12: test_cuenta_ventas.mjs)
      if (n === 'Cuando lo Llama el Bot' || _strip(n) === 'Cuando lo Llama el Bot') return uno({ tarifaCargada: 'mayor', body: { data: { key: { remoteJid: '584121112233@s.whatsapp.net' } } } });
      if (n === 'Webhook Evolution API' || _strip(n) === 'Webhook Evolution API') return uno({ body: { data: { key: { remoteJid: '584121112233@s.whatsapp.net' } } } });
      return { first: () => ({ json: {} }), all: () => [] };
    };
    return new Function('$', codigo)($)[0].json;
  } finally { Date.now = real; }
}
const DIAS_P = ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado'];
const vecesP = {}, porFechaP = {};
let findeMal = [], semanaMal = [], domMal = [];
for (let d = 0; d < 56; d++) {
  const fecha = new Date(Date.UTC(2026, 11, 21 + d, 17));   // mediodia de Ecuador
  const dow = fecha.getUTCDay();
  const c = nombreCuenta(correrCon(csvParejo, fecha.toISOString()), 'ecuador');
  porFechaP[d] = c;
  vecesP[c] = (vecesP[c] || 0) + 1;
  const esFinde = dow === 5 || dow === 6 || dow === 0;
  const bancoFinde = /^(pichincha|guayaquil)/i.test(c);
  if (esFinde && !bancoFinde) findeMal.push(DIAS_P[dow] + ' ' + c);
  if (!esFinde && bancoFinde) semanaMal.push(DIAS_P[dow] + ' ' + c);
  if (dow === 0 && c !== porFechaP[d - 1]) domMal.push(c);
}
console.log('  veces en 8 semanas: ' + JSON.stringify(vecesP));
const entreSemanaP = ['MUTUALISTA Beto', 'JEP Carla', 'JULIO Fito', 'AUSTRO Gabi', 'INTERNACIONAL Hugo'];
const findeP = ['PICHINCHA Ana', 'GUAYAQUIL Dora', 'PICHINCHA Eli', 'GUAYAQUIL Ines'];
const vecesDe = n => Object.keys(vecesP).filter(k => k.indexOf(n) !== -1).reduce((a, k) => a + vecesP[k], 0);
chk(findeMal.length === 0, 'viernes a domingo: solo Banco Pichincha/Guayaquil', '-> ' + (findeMal[0] || 'bien'));
chk(vecesDe('MUTUALISTA') > 0 && !findeMal.some(x => /MUTUALISTA/.test(x)), 'la Mutualista sale, pero solo de lunes a jueves', '-> ' + vecesDe('MUTUALISTA') + ' dias');
chk(semanaMal.length === 0, 'lunes a jueves: las otras (Pichincha/Guayaquil ya tienen el finde)', '-> ' + (semanaMal[0] || 'bien'));
chk(domMal.length === 0, 'el domingo repite la del sabado', '-> ' + (domMal[0] || 'bien'));
const vEntre = entreSemanaP.map(vecesDe), vFinde = findeP.map(n => {
  let turnos = 0; for (let d = 0; d < 56; d++) { const dow = new Date(Date.UTC(2026, 11, 21 + d, 17)).getUTCDay(); if ((dow === 5 || dow === 6) && porFechaP[d].indexOf(n) !== -1) turnos++; } return turnos; });
chk(Math.min(...vEntre) > 0 && Math.max(...vEntre) - Math.min(...vEntre) <= 1, 'lunes a jueves: todas salen casi lo mismo (ninguna se salta)', '-> ' + vEntre.join(','));
chk(Math.min(...vFinde) > 0 && Math.max(...vFinde) - Math.min(...vFinde) <= 1, 'fin de semana: todas tienen los mismos turnos', '-> ' + vFinde.join(','));
const dFinde = findeP.map(vecesDe);
chk(Math.max(...dFinde) - Math.min(...dFinde) <= 1, '...y los mismos DIAS (no siempre la misma en viernes)', '-> ' + dFinde.join(','));
chk(vecesDe('Apagada') === 0 && vecesDe('DETAL') === 0, 'nunca la apagada ni la del detal', '');
const antes = nombreCuenta(correrCon(csvParejo, '2026-12-19T17:00:00Z'), 'ecuador');
chk(antes === nombreCuenta(correrCon(csvParejo, '2026-12-20T17:00:00Z'), 'ecuador') && /^(Pichincha|Guayaquil|Mutualista)/i.test(antes), 'antes del lunes 21/12 sigue la regla vieja (sab = dom)', '-> ' + antes);

console.log(fallos ? `❌ ${fallos} fallaron` : '✅ Todas las pruebas pasaron');
