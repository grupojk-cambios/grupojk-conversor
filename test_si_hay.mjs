// Imagen "SÍ HAY" (28/12): qué países salen. Datos inventados. Correr con: node test_si_hay.mjs
import { listaSiHay } from './src/imagenSiHay.js';
let f = 0; const chk = (c, t, d = '') => { if (!c) f++; console.log('  ' + (c ? 'OK   ' : 'FALLO') + ' ' + t + (c ? '' : ' -> ' + d)); };
const P = (nombre, codigo, activo = '', envio = 5, recibo = 5) => ({ nombre, codigo, activo, tasaProveedorEnvio: envio, tasaProveedorRecibo: recibo });
const hoja = [P('Argentina', 'ARS'), P('Uruguay', 'UYU', 'no'), P('Bolivia', 'BOB', '', 7, 0), P('Perú', 'PEN', 'envio'), P('Colombia', 'COP', 'recibo'), P('Ecuador', 'USD', '', 1, 1), P('Venezuela', 'VES'),
  P('República Dominicana', 'DOP'), P('cuba', 'CUP'), P('Zelle', 'USD'), P('USDT', 'USDT', '', 0, 0), P('Honduras', 'HNL', '', 0, 0), P('Honduras 2', 'HNL', 'recibo', 5, 0),
  P('Merida-Efectivo Venezuela', 'USD', 'no'), P('Caracas-Efectivo Venezuela', 'USD', 'envio'), P('Lara-Efectivo Venezuela', 'USD')];
const l = listaSiHay(hoja), de = n => l.find(x => x.nombre === n);
chk(l.map(x => x.nombre).join() === 'Venezuela,Efectivo Venezuela,Ecuador,Colombia,Perú,Argentina,Bolivia,Rep. Dominicana,Cuba,Zelle (EEUU),USDT', 'los activos, una vez cada uno y en orden', l.map(x => x.nombre).join());
chk(!de('Uruguay') && !de('Honduras') && !de('Honduras 2'), 'no salen: el que está en "No", el que no tiene tasas, ni el que no sirve para nada');
chk(de('Perú').nota === 'Solo envío' && de('Colombia').nota === 'Solo recibir', '"Solo envío" y "Solo recibir" se dicen');
chk(de('Bolivia').nota === 'Solo envío', 'sin tasa de recibo: solo envío');
chk(!de('Argentina').nota && !de('USDT').nota && !de('Ecuador').nota, 'los normales y las cajas en dólares, sin nota');
chk(de('Efectivo Venezuela').nota === '', 'efectivo: basta una ciudad activa');
chk(!listaSiHay([P('Merida-Efectivo Venezuela', 'USD', 'no')]).length && !listaSiHay(undefined).length, 'todas las ciudades apagadas: no sale el efectivo');
console.log(f ? 'FALLARON ' + f : 'TODO OK'); process.exit(f ? 1 : 0);
