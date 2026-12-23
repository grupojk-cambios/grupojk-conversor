// Cruces especiales (columna "Cruces especiales" de la hoja de tasas): el % total manda sobre la suma de margenes, solo en
// detal y solo cuando se recibe en caja dolar. Lo demas tiene que dar EXACTAMENTE lo mismo que sin la columna.
import { readFileSync } from 'fs';
import { calcularConversion, calcularConversionInversa, porcentajeCruceEspecial, sincronizarGoogleSheets } from './src/constants.js';

let fallas = 0, n = 0;
const chk = (ok, que) => { n++; if (!ok) fallas++; console.log((ok ? '  ok   ' : '  FALLA ') + que); };
const cerca = (a, b) => Math.abs(a - b) < 0.005;

const CAB = 'Pais,Tasa Envio,Margen Envio,Tasa Recibo,Margen Recibo,Factor EUR,ISO Bandera,Código Banco,Nombre Moneda,Margen Envio Mayor,Margen Recibo Mayor,Ciudades,Proveedor,Monto Minimo,Margen Envío VIP,Comisión VIP,Margen Mayor X RST,Margen Mayor 1000';
const EV = 'Efectivo Venezuela 12';
const FILAS = [
  ['Colombia,3350,6,3375,6,,CO,COP,Peso colombiano,4,4,,x,20,,,,', ''],
  ['Ecuador,1,3,1,3,,EC,USD,Dólar estadounidense,1,1,,x,10,,,,', 'Efectivo Venezuela 10'],
  ['Venezuela,1070,6,1090,6,,VE,VES,Bolívar Digital,3,5,,x,20,,,2.3,', ''],
  ['Panamá,1,6,1,6,,PA,USD,Dólar estadounidense,4,3,,x,50,,,,', EV],
  ['Zelle,1,7,1,6,,US,USD,Dólar estadounidense,3,4,,x,50,,,2,', EV],
  ['Europa,1,20,1,15,,EU,EUR,Euro,17,1,,x,100,,,,', ''],
  ['USDT,1,5,1,5,,US,USDT,TetherUS,3,3,,x,50,,,1.8,', EV],
  ['Caracas-Efectivo Venezuela,1,10,1,6,,VE,USD,Dólar estadounidense,7,5,,x,100,,,,', ''],
  ['Merida-Efectivo Venezuela,1,10,1,6,,VE,USD,Dólar estadounidense,7,5,El Vigia,x,200,,,,', '']
];
const csvCon = [CAB + ',Cruces especiales', ...FILAS.map(([f, c]) => f + ',"' + c + '"')].join('\r\n');
const csvSin = [CAB, ...FILAS.map(([f]) => f)].join('\r\n');

// --- lector de la app (el real) ---
async function leerApp(csv){
  let guardado = '';
  globalThis.localStorage = { getItem: () => guardado, setItem: (k, v) => { guardado = v; } };
  const f0 = globalThis.fetch;
  globalThis.fetch = async () => ({ ok: true, text: async () => csv });
  try { if (!await sincronizarGoogleSheets()) throw new Error('la app no leyo la hoja'); } finally { globalThis.fetch = f0; }
  return JSON.parse(guardado);
}
// --- lector y motor del bot (sacados del workflow que se despliega) ---
const wf = JSON.parse(readFileSync('workflow_ia_atencion.json', 'utf8').replace(/^\uFEFF/, ''));
const codigo = wf.nodes.find(x => x.name.endsWith('Calculadora de Conversion')).parameters.jsCode;
const sacar = nombre => {
  const p = codigo.indexOf('function ' + nombre + '('); if (p < 0) throw new Error('falta ' + nombre + ' en el bot: construye build_ia_atencion.ps1');
  const fin = codigo.slice(p).match(/\r?\n\}|^[^\n]*\}(?=\r?\n)/); return codigo.slice(p, p + fin.index + fin[0].length);
};
const FN = ['parseCSV', 'num', 'numN', 'norm', 'construirPaises', 'tieneTasaVIP', 'tieneTasaMayorRST', 'tieneTasaMayorVolumen', 'calcularTasaEnvio', 'calcularTasaRecibo',
  'esEcuador', 'isCajaDolar', 'porcentajeCruceEspecial', 'estadoActivo', 'obtenerTasasProcesadas', 'calcularConversion', 'calcularConversionInversa'];
const bot = new Function(FN.map(sacar).join('\n') + '\nreturn {' + FN.join(',') + '};')();

const app = await leerApp(csvCon), appSin = await leerApp(csvSin);
const deBot = bot.construirPaises(csvCon);
const de = (l, nombre) => l.find(p => p.nombre === nombre);

for (const [o, pct] of [['Ecuador', 10], ['Zelle', 12], ['USDT', 12], ['Panamá', 12]])
  for (const d of ['Caracas-Efectivo Venezuela', 'Merida-Efectivo Venezuela']){
    chk(cerca(calcularConversion(de(app, o), de(app, d), 100, app), 100 - pct), `app: 100 de ${o} -> ${d} entrega ${100 - pct}`);
    chk(cerca(calcularConversionInversa(de(app, o), de(app, d), 100, app), 100 + pct), `app: para entregar 100, ${o} -> ${d} cobra ${100 + pct}`);
    chk(cerca(bot.calcularConversion(de(deBot, o), de(deBot, d), 100, deBot, 'detal'), 100 - pct), `bot: igual que la app`);
  }

let distintos = [];
for (const modo of ['detal', 'mayor', 'mayor_rst', 'mayor_volumen', 'vip'])
  for (const o of app) for (const d of app){
    if (o === d) continue;
    const a = calcularConversion(o, d, 1000, app, modo), b = calcularConversion(de(appSin, o.nombre), de(appSin, d.nombre), 1000, appSin, modo);
    if (Math.abs(a - b) > 1e-9) distintos.push(modo + ' ' + o.nombre + '>' + d.nombre);
  }
chk(distintos.length === 8 && distintos.every(x => /^detal (Ecuador|Zelle|USDT|Panamá)>.*Efectivo Venezuela$/.test(x)), 'solo cambian los 4 cruces (x 2 ciudades), solo en detal');

const z = c => ({ ...de(app, 'Zelle'), crucesEspeciales: c });
const pc = (c, d) => porcentajeCruceEspecial(z(c), de(app, d));
chk(pc('Efectivo Venezuela 12, Bolívares 10,5%', 'Venezuela') === 10.5 && pc('Efectivo Venezuela 12, Bolívares 10,5%', 'Caracas-Efectivo Venezuela') === 12, 'varios cruces en una celda, con coma decimal');
chk(pc('Efectivo Venezuela 12', 'Venezuela') === null, '"Efectivo Venezuela" no toca los bolivares');
chk(pc('Venezuela 10', 'Caracas-Efectivo Venezuela') === null, '"Venezuela" no toca el efectivo');
chk(pc('Efectivo Venezuela 12; Caracas-Efectivo Venezuela 9', 'Caracas-Efectivo Venezuela') === 9, 'una ciudad puntual manda sobre el general');
chk(pc('Efectivo Venezuela = 12%', 'Merida-Efectivo Venezuela') === 12, 'acepta = y %');
chk(pc('Efectivo Venezuela 120', 'Merida-Efectivo Venezuela') === null && pc('Efectivo Venezuela', 'Merida-Efectivo Venezuela') === null, 'un % disparatado o sin numero se ignora');
chk(cerca(calcularConversion(z('Venezuela 10'), de(app, 'Venezuela'), 100, []), 100 * 1070 * 0.9), 'de dolar a bolivares: % total sobre la tasa del proveedor');
chk(porcentajeCruceEspecial({ ...de(app, 'Colombia'), crucesEspeciales: EV }, de(app, 'Caracas-Efectivo Venezuela')) === null, 'si se recibe en moneda local no aplica');

console.log(`\n${n - fallas} de ${n} bien`);
process.exit(fallas ? 1 : 0);
