// ===== LOS DIAS CERRADOS NO GASTAN TURNO (Kelvin, 29/12) =====
// UNICO sitio de esta regla. Va dentro del bloque "CUENTAS con ROTACION DIARIA", igual en todos los que lo copian (lo pone cierres_jk.ps1).
// La lista la escribe SOLA scripts/anotar_cierres.mjs al construir (no se edita a mano): de hoy en adelante es lo que diga horario_jk.js;
// los cierres que YA PASARON se quedan para siempre, aunque el horario navideño se apague o se borre. Cuenta desde el 1/1/2027.
const CIERRES_JK = ['2027-01-01', '2027-01-02', '2027-01-03'];
const cerradoJK = d => CIERRES_JK.indexOf(d) !== -1;
const otroDiaJK = (d, n) => new Date(Date.parse(d + 'T12:00:00Z') + n * 86400000).toISOString().slice(0, 10);
const trabajadoAntesJK = d => { do d = otroDiaJK(d, -1); while (cerradoJK(d)); return d; };   // el ultimo dia que se trabajo antes de "d"
// En que dia se uso el turno que le tocaba a "d": el mismo; si fue un sabado cerrado con el domingo abierto, ese domingo; '' = en ninguno.
const usoTurnoJK = d => !cerradoJK(d) ? d : new Date(d + 'T12:00:00Z').getUTCDay() === 6 && !cerradoJK(otroDiaJK(d, 1)) ? otroDiaJK(d, 1) : '';
