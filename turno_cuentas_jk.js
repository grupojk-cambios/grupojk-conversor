// ===== USAR LA DE AYER SIN SALTARSE NINGUNA (Kelvin, 29/12) =====
// "Si hoy voy a usar la misma de ayer, mañana siga la que le tocaba hoy". UNICO sitio de como se anota; la copian build_avisos_cuentas y
// build_operadoras. Quien lo APLICA es el bloque "CUENTAS con ROTACION DIARIA" de build_ia_atencion.ps1, que copian todos los demas.
// Redis turnoCuentasJK (no se vence): { corr: { '2026-12-29': 1 }, fijas: { '2026-12-29': 'banco|numero' } }
//   corr  = cuanto se atrasa el turno DESPUES de ese dia: 1 = se repitio la de ayer; -1 = tuvo X y se uso la que seguia; 0 = normal.
//           Va por fecha y no como un contador: decirlo dos veces cuenta una sola, y "hoy pasa la que toca" lo deja en 0.
//   fijas = la cuenta que quedo puesta ese dia (los ultimos 30 dias).
// "Ayer" es el ULTIMO DIA TRABAJADO (cierres_jk.js): el lunes despues de un cierre, la de ayer es la del jueves.
// cuentaUsadaMayor:<dia> (30 dias) = la que se le paso a Carolina ese dia; la anota build_ia_atencion. Prueba: test_cuenta_ventas.mjs.
const RelojJK = Date;
const relojDeJK = ms => class extends RelojJK { constructor(...a){ if (a.length) super(...a); else super(ms); } static now(){ return ms; } };
const mediodiaJK = dia => relojDeJK(RelojJK.parse(dia + 'T17:00:00Z'));   // el reloj puesto a las 12 del dia de Ecuador de ese dia
const diaTurnoJK = ms => new RelojJK(ms - 5 * 3600000).toISOString().slice(0, 10);
const leeTurnoJK = crudo => { let v = crudo; try { if (typeof v === 'string') v = JSON.parse(v); } catch(e){ v = null; }
  const o = x => x && typeof x === 'object' && !Array.isArray(x) ? x : {}; v = o(v); return { corr: o(v.corr), fijas: o(v.fijas) }; };
function anotaTurnoJK(crudo, ahora, id, corr){
  const v = leeTurnoJK(crudo), hoy = diaTurnoJK(ahora), desde = diaTurnoJK(ahora - 30 * 86400000), fijas = {};
  for (const d in v.fijas) if (d >= desde) fijas[d] = v.fijas[d];
  if (id) fijas[hoy] = id; else delete fijas[hoy];
  return JSON.stringify({ corr: Object.assign({}, v.corr, { [hoy]: corr }), fijas });
}
// La que se uso ese dia (ultimoDia): la que quedo puesta, si no la que se le paso a Carolina, si no la que daba el turno.
const idDeAyerJK = (crudo, usada, turnoDeEseDia, ultimoDia) => leeTurnoJK(crudo).fijas[ultimoDia] || String(usada || '') || turnoDeEseDia || '';
