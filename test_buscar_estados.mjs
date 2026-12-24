// Buscador del cotizador: Efectivo Venezuela directo por estado o ciudad (Kelvin, 23/12). Correr con: node test_buscar_estados.mjs
import { agruparEfectivoVenezuela, buscarEfectivoVenezuela } from './src/constants.js';
let f = 0; const chk = (c, t, d = '') => { if (!c) f++; console.log('  ' + (c ? 'OK   ' : 'FALLO') + ' ' + t + (c ? '' : ' -> ' + d)); };
const P = (nombre, ciudades = '') => ({ id: nombre, nombre, ciudades });
const g = agruparEfectivoVenezuela([P('Colombia'), P('México'), P('Merida-Efectivo Venezuela'), P('Merida-El Vigia-Efectivo Venezuela'), P('Carabobo-Valencia-Efectivo Venezuela'), P('Carabobo-Puerto Cabello-Efectivo Venezuela'),
  P('Portuguesa-Acarigua-Efectivo Venezuela'), P('Portuguesa-Guanare-Efectivo Venezuela'), P('Caracas-Efectivo Venezuela'), P('Efectivo Venezuela-Maracay'), P('Lara-Efectivo Venezuela', 'Barquisimeto'),
  P('Falcon-Efectivo Venezuela', 'Coro, Punto Fijo'), P('Zulia-Efectivo Venezuela')]);
const b = t => buscarEfectivoVenezuela(g, t).map(x => x.estado + (x.pais ? '=' + x.pais.nombre.replace(/-?Efectivo Venezuela-?/, '') : '>')).join();
for (const [t, e] of [['Mérida', 'Merida>'], ['merida', 'Merida>'], ['mer', 'Merida>'], ['Valencia', 'Carabobo=Carabobo-Valencia'], ['carabobo', 'Carabobo>'], ['Portuguesa', 'Portuguesa>'], ['acarigua', 'Portuguesa=Portuguesa-Acarigua'],
  ['Caracas', 'Caracas=Caracas'], ['maracay', 'Maracay=Maracay'], ['aragua', 'Maracay=Maracay'], ['Barquisimeto', 'Lara=Lara'], ['lara', 'Lara=Lara'], ['punto fijo', 'Falcon=Falcon'], ['fijo', 'Falcon=Falcon'], ['Falcón', 'Falcon=Falcon'],
  ['maracaibo', 'Zulia=Zulia'], ['mara', 'Maracay=Maracay,Zulia=Zulia'], ['ca', 'Carabobo>,Caracas=Caracas'], ['efectivo caracas', 'Caracas=Caracas'], ['caracas efectivo venezuela', 'Caracas=Caracas'], ['puerto cab', 'Carabobo=Carabobo-Puerto Cabello'],
  ['', ''], ['c', ''], ['efectivo', ''], ['venezuela', ''], ['colombia', ''], ['usd', ''], ['xyz', '']]) chk(b(t) === e, '"' + t + '" -> ' + (e || '(nada)'), b(t));
chk(buscarEfectivoVenezuela(undefined, 'caracas').length === 0, 'sin estados en la hoja no falla');
const sinCiudad = agruparEfectivoVenezuela([P('Carabobo-Efectivo Venezuela')]);
chk(buscarEfectivoVenezuela(sinCiudad, 'valencia')[0]?.estado === 'Carabobo', 'Valencia encuentra Carabobo aunque la hoja no nombre la ciudad');
// Como esta la hoja de verdad (Kelvin, 23/12): el estado repetido con el MISMO nombre, y la ciudad en la columna "Ciudades"
const real = agruparEfectivoVenezuela([['Merida', 'Merida'], ['Merida', 'El Vigia'], ['Carabobo', 'Valencia'], ['Carabobo', 'Puerto Cabello'], ['Caracas', '']].map(([e, c], i) => ({ id: i, nombre: e + '-Efectivo Venezuela', ciudades: c })));
const r = t => buscarEfectivoVenezuela(real, t).map(x => x.estado + (x.pais ? '=' + x.pais.id : '>') + x.detalle).join();
for (const [t, e] of [['merida', 'Merida>2 ciudades'], ['vigia', 'Merida=1El Vigia'], ['valencia', 'Carabobo=2Valencia'], ['puerto cabello', 'Carabobo=3Puerto Cabello'], ['caracas', 'Caracas=4']]) chk(r(t) === e, 'hoja real: "' + t + '" -> ' + e, r(t));
console.log(f ? 'FALLARON ' + f : 'TODO OK'); process.exit(f ? 1 : 0);
