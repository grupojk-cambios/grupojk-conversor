// ===== HORARIO DE ATENCION (hora de Ecuador: UTC-5, sin horario de verano) =====
// UNICO sitio donde se cambian las horas: horario_jk.js. Todos los workflows copian este bloque al construirse.
// Las horas van en numero: 9 = 9:00 am, 18.5 = 6:30 pm, 19.5 = 7:30 pm (solo horas en punto o y media).
const HORARIO_JK = { semana: [9, 18.5], domingo: [10, 15] };   // el HABITUAL: lunes a sabado, y domingo
// ----- HORARIO EVENTUAL (Kelvin, 21/12) -----
// Horarios de temporada que mandan sobre el habitual entre 'desde' y 'hasta' (los dos dias incluidos).
//   activo: true = encendido, false = apagado.   fechas: dias especiales ([abre, cierra], o null = CERRADO todo el dia).
// Para otra temporada: copiar un bloque { ... }, cambiarle nombre, fechas y horas. Al pasar 'hasta' vuelve solo el habitual.
const HORARIOS_EVENTUALES = [
  { nombre: 'HORARIO NAVIDEÑO', activo: true, desde: '2026-12-01', hasta: '2027-01-03',
    semana: [9, 19.5], domingo: [10, 17],
    fechas: { '2026-12-24': [9, 16], '2026-12-25': null, '2026-12-31': [9, 16],
              '2027-01-01': null, '2027-01-02': null, '2027-01-03': null } }
];
const DIAS_JK = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const MESES_JK = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const horaJK = h => (Math.floor(h) % 12 || 12) + (h % 1 ? ':30 ' : ':00 ') + (h >= 12 ? 'pm' : 'am');
const fechaJK = d => DIAS_JK[d.getUTCDay()] + ' ' + d.getUTCDate() + ' de ' + MESES_JK[d.getUTCMonth()];
// El dia de Ecuador de 'ec' (hora de Ecuador puesta como UTC): su horario eventual (si hay) y su rango (null = cerrado todo el dia).
function diaJK(ec){
  const f = ec.toISOString().slice(0, 10);
  const ev = HORARIOS_EVENTUALES.find(e => e.activo && f >= e.desde && f <= e.hasta) || null;
  const especial = Boolean(ev && ev.fechas && Object.prototype.hasOwnProperty.call(ev.fechas, f));
  const h = ev || HORARIO_JK;
  return { ev, especial, rango: especial ? ev.fechas[f] : (ec.getUTCDay() === 0 ? h.domingo : h.semana) };
}
function horarioDe(ms){
  const DIA = 86400000;
  const ec = new Date(ms - 5 * 3600000);
  const horas = ec.getUTCHours() + ec.getUTCMinutes() / 60;
  const cero = Math.floor(ec.getTime() / DIA) * DIA;   // las 00:00 de hoy en Ecuador (puesta como UTC)
  const rango = diaJK(ec).rango;
  const abierto = Boolean(rango) && horas >= rango[0] && horas < rango[1];
  // De madrugada abre hoy; si ya cerro (o hoy no se labora), el proximo dia que SI se labora.
  let n = (rango && horas < rango[0]) ? 0 : 1;
  while (n < 60 && !diaJK(new Date(cero + n * DIA)).rango) n++;
  const abre = new Date(cero + n * DIA);
  const horaAbre = (diaJK(abre).rango || HORARIO_JK.semana)[0];
  const dowAbre = abre.getUTCDay();
  const conDia = (dowAbre === 0 || (n === 1 && dowAbre === 1)) ? ' ' + DIAS_JK[dowAbre] : '';
  const cuando = n === 0 ? 'hoy' + conDia : (n === 1 ? 'mañana' + conDia : 'el ' + fechaJK(abre));
  return { abierto, rango, noLabora: !rango, diasParaAbrir: n, proximaApertura: cero + n * DIA + horaAbre * 3600000 + 5 * 3600000,
           cuandoAbre: cuando + ' a partir de las ' + horaJK(horaAbre) };
}
