// 29/12 (Kelvin): los dias que no se trabaja no gastan turno de cuenta, y "la de ayer" es la del ultimo dia trabajado.
// Usa el codigo YA CONSTRUIDO de los 5 workflows. Datos INVENTADOS. Correr con:  node test_cuentas_dias_cerrados.mjs
import { readFileSync } from 'fs';
import { cierresAlDia, anotadosEn } from './scripts/anotar_cierres.mjs';
const leer = f => readFileSync(f, 'utf8').replace(/^\uFEFF/, '').replace(/\r/g, '');
const wf = f => JSON.parse(leer('workflow_' + f + '.json')), nodo = (w, n) => w.nodes.find(x => x.name === n), js = (w, n) => nodo(w, n).parameters.jsCode.replace(/\r/g, '');
const IA = wf('ia_atencion'), MAY = wf('mayor'), AV = wf('avisos_cuentas'), OP = wf('operadoras'), PO = wf('poner_cuenta_hoy');
let f = 0; const chk = (c, t, d = '') => { if (!c) f++; console.log('  ' + (c ? 'OK   ' : 'FALLO') + ' ' + t + (c ? '' : ' -> ' + d)); };

// ---------- los cinco bots, con la lista de cierres que se quiera ----------
const LINEA = /const CIERRES_JK = \[[^\]]*\];/g;
let cierres = null, ahora = 0, hoja = [], turno = null, monedas = null, usada = null;
const con = c => cierres ? c.replace(LINEA, 'const CIERRES_JK = ' + JSON.stringify(cierres) + ';') : c;
const Real = Date, Reloj = class extends Real { constructor(...a){ if (a.length) super(...a); else super(ahora); } static now(){ return ahora; } };
const datosDe = n => `*CUENTA AUTORIZADA USD*\n\n🏦1) ${n}\n*Banco*\nCédula: 0900000001\n*Ana Prueba*`;
const csv = () => 'Pais,Metodo,Disponible,Datos,Notas,Tipo\n' + hoja.map(c => ['Ecuador', c.m, 'SI', '"' + datosDe(c.n) + '"', '', c.t || 'MAYOR'].join(',')).join('\n');
const num = t => (/\b\d{8}\b/.exec(String(t || '').replace(/0900000001/g, '')) || [''])[0];
const lee = n => ({ first: () => ({ json: /Turno/.test(n) ? { turno } : /Monedas/.test(n) ? { monedas } : /Ayer/.test(n) ? { usada } : { data: csv() } }) });
const cache = {}, hacer = (k, args, c) => { const q = k + JSON.stringify(cierres); return cache[q] || (cache[q] = new Function(...args, con(c))); };
const corta = (c, a, b, mas = 0) => { const i = c.indexOf(a), j = c.indexOf(b, i); if (i < 0 || j < 0) throw new Error('no encuentro ' + a); return c.slice(i, j + mas); };
const cI = js(IA, 'Code in JavaScript'), cM = js(MAY, 'Decidir Publicacion'), cO = js(OP, 'Decidir Cuenta Verificada').split('// Pasaron 20 segundos')[0], cP = js(PO, 'Calcular Cambio'), cA = js(AV, 'Armar Respuesta');
const privado = modo => { const r = hacer('ia', ['$', 'Date', 'modo'], 'const memoria = {}, respaldo = {}, HORAS_RESPALDO_CUENTAS = 0, copiaVigente = () => false;\n' + corta(cI, 'function parseCSV(text){', '\n}\n', 3)
  + corta(cI, '// ===== CUENTAS con ROTACION DIARIA', '// ===== PERFIL DEL CLIENTE') + '\nreturn cuentas;')(lee, Reloj, modo); return num((r[0] || {}).Datos); };
const iM = cM.indexOf('function cuentaHoyDe(pais){'), fM = cM.indexOf('\n}\n', cM.indexOf("return c ? String(c.Datos || '')", iM)) + 3;
const grupo = () => num(hacer('mayor', ['$', 'Date'], cM.slice(iM, fM) + "\nreturn cuentaHoyDe('ecuador');")(lee, Reloj));
const opera = que => hacer('op' + que, ['Date', 'csv', 'mon', 'tur', 'usada', 'pide'], cO + '\n' + que)(Reloj, csv(), monedas, turno, usada, { ayer: true });
const carolina = () => num(opera('return cuentasDelMayorJK(csv, mon, tur).ecuador.Datos;'));
const poner = () => { const filas = hoja.map((c, i) => ({ row_number: i + 2, Pais: 'Ecuador', Metodo: c.m, Disponible: 'SI', Datos: datosDe(c.n), Notas: '', Tipo: c.t || 'MAYOR' }));
  const r = hacer('po', ['$', 'Date', 'filas'], cP.slice(0, cP.indexOf('\nconst filas = $input')) + '\nreturn filaDeHoy(filas);')(lee, Reloj, filas); return num((filas.find(x => x.row_number === r) || {}).Datos); };
const AF = Object.getPrototypeOf(async function(){}).constructor;
const avisos = async pedido => { const base = { msgId: 'M1', jid: 'g', texto: 'x', ordenes: true };
  const $ = n => ({ first: () => ({ json: n === 'Entender Pedido' ? Object.assign({}, base, pedido) : lee(n).first().json }), all: () => [{ json: n === 'Entender Pedido' ? Object.assign({}, base, pedido) : {} }] });
  const e = [{ json: {} }]; return (await new AF('$', 'Date', '$input', '$getWorkflowStaticData', con(cA))($, Reloj, { first: () => e[0], all: () => e }, () => ({}))).map(x => x.json); };
const pon = d => { ahora = Real.parse(d + 'T15:00:00Z'); };
const todos = async d => { pon(d); const a = [privado('mayor'), grupo(), carolina(), poner(), num((await avisos({ pedido: 'cuenta', paises: ['ecuador'], modo: 'mayor' }))[0].texto)]; return a.every(x => x && x === a[0]) ? a[0] : 'DISTINTAS ' + a; };
const dias = (d, n) => Array.from({ length: n }, (_, i) => new Real(Real.parse(d + 'T12:00:00Z') + i * 86400000).toISOString().slice(0, 10));
const S = ['10000001', '10000002', '10000003', '10000004', '10000005'], F = ['20000001', '20000002', '20000003'];
const arma = (s = 5, w = 3) => { hoja = [...S.slice(0, s).map((n, i) => ({ m: i === 1 ? 'Mutualista Pichincha' : 'Banco Uno', n })), ...F.slice(0, w).map((n, i) => ({ m: i % 2 ? 'Banco Guayaquil' : 'Banco Pichincha', n })), { m: 'Banco Uno', n: '30000001', t: 'DETAL' }]; turno = monedas = usada = null; };
const sigue = (lista, a, b) => lista[(lista.indexOf(a) + 1) % lista.length] === b;
const dow = d => new Real(d + 'T12:00:00Z').getUTCDay();

console.log('=== 1) Año nuevo: 1, 2 y 3 de enero cerrados ===');
arma(); cierres = null;
{ const v = {}; for (const d of dias('2026-12-29', 14)) v[d] = await todos(d);
  chk(Object.values(v).every(x => !/DIST/.test(x)), 'los cinco bots dan la misma cada dia', JSON.stringify(v));
  chk(sigue(S, v['2026-12-30'], v['2026-12-31']) && sigue(S, v['2026-12-31'], v['2027-01-04']) && sigue(S, v['2027-01-04'], v['2027-01-05']), 'jueves 31 -> lunes 4 -> martes 5: una detras de otra', JSON.stringify(v));
  chk(v['2027-01-08'] === v['2027-01-01'] && sigue(F, v['2027-01-08'], v['2027-01-09']) && v['2027-01-10'] === v['2027-01-09'], 'viernes 8 va la que le tocaba al viernes 1; el sabado la que sigue y el domingo la repite', JSON.stringify(v));
  const con3 = v['2027-01-08']; cierres = []; chk(await todos('2027-01-08') !== con3, '   ...sin cierres seria otra (si no, esta prueba no prueba nada)'); }

console.log('=== 2) Cualquier cierre: nadie se salta ni se repite ===');
for (const [s, w] of [[5, 3], [4, 2], [3, 4 - 1], [5, 1]]) for (const [q, c] of [['ninguno', []], ['un miercoles', ['2027-02-10']], ['lunes y martes', ['2027-02-08', '2027-02-09']], ['solo un viernes', ['2027-02-12']], ['sabado y domingo', ['2027-02-13', '2027-02-14']],
  ['solo un sabado', ['2027-02-13']], ['solo un domingo', ['2027-02-14']], ['ocho dias', dias('2027-02-10', 8)]]){
  arma(s, w); cierres = c; let bien = true, sem = null, fin = null; const v = {};
  for (const d of dias('2027-02-01', 35)){ v[d] = await todos(d); if (c.includes(d)) continue; if (/DIST/.test(v[d])) bien = d + ' ' + v[d];
    if (dow(d) >= 1 && dow(d) <= 4){ if (sem && !sigue(S.slice(0, s), sem, v[d])) bien = d + ' ' + sem + ' ' + v[d]; sem = v[d]; }
    else { const ant = dias('2027-02-01', 35)[dias('2027-02-01', 35).indexOf(d) - 1], repite = dow(d) === 0 && !c.includes(ant);
      if (repite ? v[d] !== v[ant] : (w % 2 && w > 1 && fin && !sigue(F.slice(0, w), fin, v[d]))) bien = d + ' finde ' + fin + ' ' + v[d]; fin = v[d]; } }
  chk(bien === true, s + '+' + w + ' cuentas, cerrado ' + q, bien); }

console.log('=== 3) La de ayer = la del ultimo dia trabajado ===');
arma(); cierres = null;
const jue = await todos('2026-12-31'), lun = await todos('2027-01-04'), mar = await todos('2027-01-05');
{ pon('2027-01-04'); const p = opera('return cuentaPedidaJK(csv, mon, tur, usada, pide, Date.now());'); chk(p.cambia && num(p.texto) === jue && p.corr === 1, 'lunes 4, "usemos la de ayer": la del jueves 31', JSON.stringify(p));
  turno = opera("return anotaTurnoJK(tur, Date.now(), '" + p.id + "', 1);"); chk(await todos('2027-01-05') === lun && await todos('2027-01-06') === mar, '   ...y el martes va la que tocaba el lunes'); 
  pon('2027-01-05'); const q = opera('return cuentaPedidaJK(csv, mon, tur, usada, pide, Date.now());'); chk(num(q.texto) === jue, '   ...el martes "la de ayer" es la que se puso el lunes', JSON.stringify(q)); }
{ arma(); pon('2027-01-04'); usada = 'banco uno|' + S.find(x => ![jue, lun, S[1]].includes(x)); const p = opera('return cuentaPedidaJK(csv, mon, tur, usada, pide, Date.now());'); chk(num(p.texto) === num(usada), 'si el jueves se uso otra, es esa', JSON.stringify(p)); }
for (const w of [OP, AV]) { const e = nodo(w, 'Redis Leer Cuenta de Ayer').parameters.key.replace(/^=\{\{/, '').replace(/\}\}$/, ''), k = d => { pon(d); return new Function('Date', 'return (' + e + ')')(Reloj); };
  chk(!/\}\}/.test(e) && ['2027-01-02', '2027-01-03', '2027-01-04'].every(d => k(d) === 'cuentaUsadaMayor:2026-12-31') && k('2027-01-05') === 'cuentaUsadaMayor:2027-01-04' && k('2026-12-30') === 'cuentaUsadaMayor:2026-12-29', w.name + ': lee en Redis la del ultimo dia trabajado', k('2027-01-04')); }
{ const t = nodo(IA, 'Redis Guardar Cuenta Verificar').parameters.ttl, v = j => new Function('$json', 'return ' + t.replace(/^=\{\{/, '').replace(/\}\}$/, ''))(j); chk(v({}) === 172800 && v({ ttl: 2592000 }) === 2592000 && /ttl: 2592000/.test(js(IA, 'Cuenta para Verificar')), 'la usada se guarda 30 dias (antes 2: tras el cierre ya no estaba); lo demas igual'); }
{ arma(); pon('2027-01-04'); const r = (await avisos({ pedido: 'cuenta_hoy', pais: 'ecuador', buscar: [jue] }))[0]; chk(r.guardarTurno && JSON.parse(r.guardarTurno).corr['2027-01-04'] === 1 && /misma de ayer/.test(r.texto), '"hoy pasa la..." en ordenes con la del jueves: cuenta como repetir', JSON.stringify(r)); }
{ arma(); pon('2027-01-04'); const t = new Real(ahora - 20 * 86400000).toISOString().slice(0, 10); turno = JSON.stringify({ corr: {}, fijas: { [t]: 'x' } }); chk(JSON.parse(opera("return anotaTurnoJK(tur, Date.now(), 'y', 0);")).fijas[t] === 'x', 'la cuenta puesta antes de un cierre largo no se olvida'); }

console.log('=== 4) Repetir o X cerca de un cierre ===');
{ arma(); cierres = ['2027-02-10']; turno = JSON.stringify({ corr: { '2027-02-10': 1 } }); const a = await todos('2027-02-11'); turno = null; chk(a === await todos('2027-02-11'), 'lo que se anote en un dia cerrado no atrasa dos veces'); }
{ arma(); cierres = ['2027-02-13']; const sab = await todos('2027-02-14'); chk(sigue(F, await todos('2027-02-12'), sab) && sigue(F, sab, await todos('2027-02-19')), 'sabado cerrado y domingo abierto: el domingo usa la del sabado y ese turno se gasta');
  turno = JSON.stringify({ corr: { '2027-02-14': 1 } }); chk(await todos('2027-02-19') === sab, '   ...si ese domingo se repitio la de ayer, el viernes va la que tocaba');
  turno = JSON.stringify({ corr: {}, fijas: { '2027-02-13': 'banco pichincha|' + F[0] } }); chk(await todos('2027-02-14') === sab, '   ...lo puesto en el sabado cerrado no se arrastra'); }
for (const malo of ['{malo', '[]', '5', undefined]) { arma(); cierres = null; const bien = await todos('2027-01-08'); turno = malo; chk(await todos('2027-01-08') === bien, 'Redis dañado (' + malo + '): el turno normal, con los cierres'); }
{ arma(); cierres = []; pon('2027-02-11'); const a = privado('detal'); cierres = ['2027-02-10']; chk(a === '30000001' && privado('detal') === a, 'el detal no cambia'); }

console.log('=== 5) La lista de cierres sale de horario_jk.js y no se pierde ===');
{ const H = leer('horario_jk.js'), ms = d => Real.parse(d + 'T15:00:00Z'), N3 = ['2027-01-01', '2027-01-02', '2027-01-03'], ig = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const FIJO = "const HORARIO_JK = { semana: [9, 18.5], domingo: [10, 15] };\nconst HORARIOS_EVENTUALES = [{ activo: true, desde: '2026-12-01', hasta: '2027-01-03', semana: [9, 19.5], domingo: [10, 17], fechas: { '2026-12-25': null, '2027-01-01': null, '2027-01-02': null, '2027-01-03': null } }];\n" + H.slice(H.indexOf('function diaJK(ec){'), H.indexOf('function horarioDe'));
  const off = FIJO.replace('activo: true', 'activo: false'), sin = FIJO.replace(/HORARIOS_EVENTUALES = \[.*\];/, 'HORARIOS_EVENTUALES = [];');
  chk(ig(cierresAlDia(FIJO, [], ms('2026-12-29')), N3), 'el 25/12 no cuenta; 1, 2 y 3 de enero si');
  chk(ig(cierresAlDia(off, N3, ms('2027-01-05')), N3) && ig(cierresAlDia(sin, N3, ms('2027-06-01')), N3), 'apagado o borrado despues: los cierres pasados se quedan');
  chk(ig(cierresAlDia(off, N3, ms('2026-12-30')), []), 'apagado ANTES de que pasen: esos dias se trabajan y dejan de contar');
  chk(ig(cierresAlDia(FIJO.replace("'2027-01-02': null", "'2027-01-02': [9, 14]"), N3, ms('2026-12-30')), ['2027-01-01', '2027-01-03']), 'abrir un dia futuro: sale de la lista');
  chk(ig(cierresAlDia(FIJO.replace("hasta: '2027-01-03'", "hasta: '2027-01-04'").replace("'2027-01-03': null", "'2027-01-03': null, '2027-01-04': null"), N3, ms('2026-12-30')), [...N3, '2027-01-04']), 'cerrar otro dia futuro: entra');
  chk(ig(cierresAlDia(off, N3, ms('2027-01-02')), ['2027-01-01']), 'apagado a mitad del cierre: solo queda lo que ya paso');
  arma(); cierres = cierresAlDia(FIJO, [], ms('2026-12-29')); const antes = []; for (const d of dias('2027-01-04', 40)) antes.push(await todos(d));
  cierres = cierresAlDia(sin, cierres, ms('2027-01-06')); const desp = []; for (const d of dias('2027-01-04', 40)) desp.push(await todos(d)); chk(ig(antes, desp), 'al borrar el horario navideño el orden no da ningun salto (40 dias)');
  const lista = anotadosEn(leer('cierres_jk.js')); chk(ig(lista, cierresAlDia(H, lista, Real.now())), 'cierres_jk.js esta al dia con horario_jk.js (si falla: falta construir)');
  const regla = leer('cierres_jk.js').trimEnd(); for (const [w, n] of [[IA, 'Code in JavaScript'], [MAY, 'Decidir Publicacion'], [AV, 'Armar Respuesta'], [OP, 'Decidir Cuenta Verificada'], [PO, 'Calcular Cambio'], [PO, 'Comprobar']])
    chk(js(w, n).split('const CIERRES_JK').length === 2 && js(w, n).includes(regla) && js(w, n).split('const HORARIO_JK').length <= 2, w.name + ' / ' + n + ': la misma regla, una sola vez'); }

console.log(f ? '\n' + f + ' FALLAS' : '\nTODO BIEN'); process.exit(f ? 1 : 0);
