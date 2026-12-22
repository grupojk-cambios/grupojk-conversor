// Prueba del HORARIO EVENTUAL (horario_jk.js): el navideño, los dias especiales, el encendido/apagado y que TODOS los
// workflows (detal, mayor, avisos de apertura/cierre y operaciones de la noche) lleven el mismo horario.
// Correr con:  node test_horario_eventual.mjs
import { readFileSync } from 'fs';

const leer = f => readFileSync(f, 'utf8').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
const wf = f => JSON.parse(readFileSync(f, 'utf8').replace(/^\uFEFF/, ''));
const nodo = (w, n) => w.nodes.find(x => x.name === n);
const code = (f, n) => nodo(wf(f), n).parameters.jsCode;
const ec = (fecha, hora) => Date.parse(fecha + 'T' + hora + ':00-05:00');      // hora de Ecuador -> ms
const JS = leer('horario_jk.js').trimEnd();
const cargar = js => new Function(js + '\nreturn horarioDe;')();
const horarioDe = cargar(JS);

let fallos = 0;
const chk = (ok, etiqueta, detalle) => { if (!ok) fallos++; console.log('  ' + (ok ? 'OK   ' : 'FALLO') + ' ' + etiqueta + (ok ? '' : '  ' + (detalle || ''))); };
const conReloj = (ms, fn) => { const real = Date.now; Date.now = () => ms; try { return fn(); } finally { Date.now = real; } };

console.log('=== 1) Horario navideño, dias especiales y vuelta al habitual ===');
// 24/12/2026 es jueves, 27/12 domingo, 31/12 jueves, 3/1/2027 domingo, 4/1 lunes.
for (const [f, h, abierto, cuando] of [
  ['2026-11-30', '18:30', false, 'mañana a partir de las 9:00 am'],
  ['2026-12-01', '19:29', true, 'mañana a partir de las 9:00 am'],
  ['2026-12-21', '19:29', true, 'mañana a partir de las 9:00 am'],
  ['2026-12-21', '19:30', false, 'mañana a partir de las 9:00 am'],
  ['2026-12-24', '08:59', false, 'hoy a partir de las 9:00 am'],
  ['2026-12-24', '15:59', true, 'el sábado 26 de diciembre a partir de las 9:00 am'],
  ['2026-12-24', '16:00', false, 'el sábado 26 de diciembre a partir de las 9:00 am'],
  ['2026-12-25', '08:00', false, 'mañana a partir de las 9:00 am'],
  ['2026-12-25', '12:00', false, 'mañana a partir de las 9:00 am'],
  ['2026-12-26', '19:00', true, 'mañana domingo a partir de las 10:00 am'],
  ['2026-12-27', '16:59', true, 'mañana lunes a partir de las 9:00 am'],
  ['2026-12-27', '17:00', false, 'mañana lunes a partir de las 9:00 am'],
  ['2026-12-31', '15:59', true, 'el lunes 4 de enero a partir de las 9:00 am'],
  ['2026-12-31', '16:00', false, 'el lunes 4 de enero a partir de las 9:00 am'],
  ['2027-01-01', '12:00', false, 'el lunes 4 de enero a partir de las 9:00 am'],
  ['2027-01-02', '12:00', false, 'el lunes 4 de enero a partir de las 9:00 am'],
  ['2027-01-03', '12:00', false, 'mañana lunes a partir de las 9:00 am'],
  ['2027-01-04', '09:00', true, 'mañana a partir de las 9:00 am'],
  ['2027-01-04', '18:29', true, 'mañana a partir de las 9:00 am'],
  ['2027-01-04', '18:30', false, 'mañana a partir de las 9:00 am'],
  ['2027-01-10', '14:59', true, 'mañana lunes a partir de las 9:00 am'],
  ['2027-01-10', '15:00', false, 'mañana lunes a partir de las 9:00 am']]) {
  const r = horarioDe(ec(f, h));
  chk(r.abierto === abierto && r.cuandoAbre === cuando, f + ' ' + h + ' -> ' + (abierto ? 'ABIERTO' : 'cerrado'), r.abierto + ', ' + r.cuandoAbre);
}
chk(horarioDe(ec('2026-12-31', '16:00')).proximaApertura === ec('2027-01-04', '09:00'), 'la proxima apertura desde el 31 es el lunes 4 a las 9:00');

console.log('=== 2) Apagado: manda el horario habitual ===');
{
  const h = cargar(JS.replace('activo: true, desde', 'activo: false, desde'));
  chk(h(ec('2026-12-21', '18:30')).abierto === false && h(ec('2026-12-25', '12:00')).abierto === true, 'con activo: false no aplica nada del navideño');
}

console.log('=== 3) El MISMO horario en todos los workflows ===');
const NODOS = [['workflow_ia_atencion.json', 'Revisar Operacion'], ['workflow_debounce_admin.json', 'Prep Debounce'], ['workflow_mayor.json', 'Decidir Publicacion'],
  ['workflow_mayor_alertas.json', 'Armar Alertas'], ['workflow_mayor_noche.json', 'Toca Abrir?'], ['workflow_liberar_noche.json', 'Toca Abrir?'], ['workflow_apertura_cierre.json', 'Logica Apertura/Cierre'],
  ['workflow_avisos_cuentas.json', 'Entender Pedido']];
for (const [f, n] of NODOS) chk(code(f, n).replace(/\r\n/g, '\n').includes(JS), f + ' / ' + n + ' lleva horario_jk.js tal cual (si falla: falta construir)');

console.log('=== 4) Operaciones de la noche: solo al abrir ===');
for (const [f, sigue] of [['workflow_liberar_noche.json', 'Leer Grupos de Pais'], ['workflow_mayor_noche.json', 'Leer RST en Espera']]) {
  const w = wf(f);
  chk(w.connections['Cada Mañana'].main[0][0].node === 'Toca Abrir?' && w.connections['Toca Abrir?'].main[0][0].node === sigue, f + ': Cada Mañana -> Toca Abrir? -> ' + sigue);
  const toca = (d, h, modo) => conReloj(ec(d, h), () => new Function('$execution', code(f, 'Toca Abrir?'))({ mode: modo || 'production' }).length === 1);
  // Todas las corridas del reloj ('0 5,35 6-13 * * *') de un dia
  const corridas = d => { const r = []; for (let h = 6; h <= 13; h++) for (const m of ['05', '35']) { const t = String(h).padStart(2, '0') + ':' + m; if (toca(d, t)) r.push(t); } return r.join(); };
  for (const [d, esperado] of [['2026-12-22', '09:05'], ['2026-12-24', '09:05'], ['2026-12-25', ''], ['2026-12-26', '09:05'], ['2026-12-27', '10:05'], ['2027-01-01', ''], ['2027-01-03', ''], ['2027-01-04', '09:05'], ['2027-01-10', '10:05']])
    chk(corridas(d) === esperado, '   ' + d + ' -> ' + (esperado || 'no corre'), corridas(d));
  chk(toca('2026-12-25', '12:00', 'test'), '   a mano en n8n corre siempre');
}

console.log('=== 5) Avisos de apertura y cierre en los grupos ===');
{
  const w = wf('workflow_apertura_cierre.json');
  const cron = nodo(w, 'Schedule Trigger').parameters.rule.interval.map(i => i.expression).join();
  chk(cron === '0 1,31 6-23 * * *', 'el reloj revisa cada media hora', cron);
  const avisos = d => { const r = []; for (let h = 6; h <= 23; h++) for (const m of ['01', '31']) { const t = String(h).padStart(2, '0') + ':' + m;
    const x = conReloj(ec(d, t), () => new Function('$execution', code('workflow_apertura_cierre.json', 'Logica Apertura/Cierre'))({ mode: 'production' })); if (x.length) r.push(t + ' ' + x[0].json.tipo + (x[0].json.texto ? ': ' + x[0].json.texto : '')); } return r.join(' | '); };
  for (const [d, e] of [
    ['2026-12-22', '09:01 apertura | 19:31 cierre: ¡Buenas noches! Hasta mañana'],
    ['2026-12-24', '09:01 apertura | 16:01 cierre: ¡Buenas tardes! Volvemos el sábado 26 de diciembre a partir de las 9:00 am. Los depósitos que lleguen desde ahora se procesan ese día.'],
    ['2026-12-25', ''],
    ['2026-12-27', '10:01 apertura | 17:01 cierre: ¡Buenas tardes! Hasta mañana'],
    ['2026-12-31', '09:01 apertura | 16:01 cierre: ¡Buenas tardes! Volvemos el lunes 4 de enero a partir de las 9:00 am. Los depósitos que lleguen desde ahora se procesan ese día.'],
    ['2027-01-02', ''],
    ['2027-01-04', '09:01 apertura | 18:31 cierre: ¡Buenas tardes! Hasta mañana'],
    ['2027-01-10', '10:01 apertura | 15:01 cierre: ¡Buenas tardes! Hasta mañana']]) chk(avisos(d) === e, d + ' -> ' + (e || 'ningun aviso'), avisos(d));
}

console.log('=== 6) Lo que el bot le dice al cliente ===');
{
  const revisar = ms => conReloj(ms, () => new Function('$', code('workflow_ia_atencion.json', 'Revisar Operacion'))(n => {
    if (n === 'Cuando lo Llama el Bot') return { first: () => ({ json: { mensajes: [{ id: 'M0', texto: 'hola' }] } }) };
    if (n === 'Code in JavaScript') return { first: () => ({ json: { cuentas: [], modo: 'detal', nombreCliente: '' } }) };
    if (n === 'Redis Leer Pregunta') return { first: () => ({ json: { pregunta: '0' } }) };
    return { first: () => ({ json: {} }), all: () => [{ json: {} }] };
  })[0].json);
  const hoy = revisar(ec('2026-12-22', '12:00'));
  console.log('     ' + hoy.horarioAtencion);
  chk(/^HORARIO NAVIDEÑO \(temporal\): lunes a sabado de 9:00 am a 7:30 pm y domingo de 10:00 am a 5:00 pm\./.test(hoy.horarioAtencion), 'dice el horario navideño');
  chk(/jueves 24 de diciembre de 9:00 am a 4:00 pm; viernes 25 de diciembre CERRADO/.test(hoy.horarioAtencion), 'y las fechas especiales');
  chk(/Desde el lunes 4 de enero vuelve el horario habitual: lunes a sabado de 9:00 am a 6:30 pm y domingo de 10:00 am a 3:00 pm/.test(hoy.horarioAtencion), 'y cuando vuelve el habitual');
  chk(/Hoy atendemos de 9:00 am a 7:30 pm\.$/.test(hoy.horarioAtencion) && hoy.horarioTexto === '', 'y a que hora cerramos hoy');
  const nav = revisar(ec('2026-12-25', '12:00'));
  chk(/HOY NO SE LABORA: abrimos mañana a partir de las 9:00 am\.$/.test(nav.horarioAtencion), 'el 25: hoy no se labora');
  chk(/Hoy no estamos laborando 🕘 Si deseas depositar/.test(nav.horarioTexto) && !/Ya por hoy cerramos/.test(nav.horarioTexto), 'el 25 no dice "ya por hoy cerramos"');
  chk(/Ya por hoy cerramos 🕘 Te puedo cotizar y recibir desde ahora, pero el envío sale el lunes 4 de enero/.test(revisar(ec('2026-12-31', '17:00')).horarioTexto), 'el 31 en la tarde: el envío sale el lunes 4 de enero');
  const ene = revisar(ec('2027-01-05', '12:00')).horarioAtencion;
  chk(ene === 'lunes a sabado de 9:00 am a 6:30 pm y domingo de 10:00 am a 3:00 pm. Hoy atendemos de 9:00 am a 6:30 pm.', 'en enero solo el habitual', ene);
  const sm = nodo(wf('workflow_ia_atencion.json'), 'AI Agent').parameters.options.systemMessage;
  chk(/HORARIO DE ATENCION[^\n]*Revisar Operacion[^\n]*horarioAtencion/.test(sm) && !/6:00 pm|2:00 pm/.test(sm), 'el prompt usa ese horario y no trae horas fijas');
}

console.log(fallos ? ('FALLARON ' + fallos) : 'TODO OK');
process.exit(fallos ? 1 : 0);
