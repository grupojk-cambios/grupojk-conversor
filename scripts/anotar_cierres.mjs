// Pone al dia la lista de cierres_jk.js con lo que dice horario_jk.js. La llama sola cierres_jk.ps1 cada vez que se construye.
//   - lo que ya paso no se toca: asi, apagar o borrar un horario eventual viejo no mueve el orden de las cuentas;
//   - de hoy (hora de Ecuador) en adelante se calcula otra vez: abrir o cerrar un dia futuro si cuenta.
// Imprime { diaCerrado: ultimo dia trabajado antes }, para leer en Redis la cuenta que se uso ese dia.
import { readFileSync, writeFileSync } from 'fs';
import { pathToFileURL } from 'url';

const DESDE = '2027-01-01';      // el 25/12/2026 ya habia pasado cuando se hizo esto: no cuenta
const DIAS_ADELANTE = 730;
export function cierresAlDia(horarioJs, anotados, ahora){
  const diaJK = new Function(horarioJs + '\nreturn diaJK;')();
  const cero = Math.floor((ahora - 5 * 3600000) / 86400000) * 86400000, hoy = new Date(cero).toISOString().slice(0, 10);
  const lista = anotados.filter(d => d < hoy);
  for (let n = 0; n <= DIAS_ADELANTE; n++){
    const ec = new Date(cero + n * 86400000), d = ec.toISOString().slice(0, 10);
    if (d >= DESDE && !diaJK(ec).rango) lista.push(d);
  }
  return lista;
}
const LINEA = /^const CIERRES_JK = (\[[^\]]*\]);$/m;
export const anotadosEn = js => JSON.parse(LINEA.exec(js)[1].replace(/'/g, '"'));

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href){
  const de = f => new URL('../' + f, import.meta.url), leer = f => readFileSync(de(f), 'utf8').replace(/^\uFEFF/, '');
  const antes = leer('cierres_jk.js');
  const despues = antes.replace(LINEA, 'const CIERRES_JK = [' + cierresAlDia(leer('horario_jk.js'), anotadosEn(antes), Date.now()).map(d => "'" + d + "'").join(', ') + '];');
  if (despues !== antes) writeFileSync(de('cierres_jk.js'), despues);
  const { lista, antesDe } = new Function(despues + '\nreturn { lista: CIERRES_JK, antesDe: trabajadoAntesJK };')();
  console.log(JSON.stringify(Object.fromEntries(lista.map(d => [d, antesDe(d)]))));
}
