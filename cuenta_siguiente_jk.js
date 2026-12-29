// ===== LA X DE CAROLINA PASA A LA CUENTA QUE SIGUE (Kelvin, 28/12) =====
// "Si es la X es porque la cuenta no sirve, entonces el bot deberia pasarle la que sigue". UNICO sitio de esta regla; la copia build_operadoras
// (necesita cuenta_ventas_mayor.js, disponibilidad_jk.js, cuenta_hoy_jk.js y turno_cuentas_jk.js). El reparto NO se repite aqui: __BLOQUE_CUENTAS__ es el bloque
// "CUENTAS con ROTACION DIARIA" de build_ia_atencion.ps1, copiado al construir; solo se le agrega que diga el grupo del dia (gruposHoy).
// La siguiente queda en monedasJK, igual que "hoy pasa la...": por eso los clientes del mayor tambien la reciben.
// (29/12) Al otro dia va la que viene DESPUES de la que se uso, para que no salga dos dias seguidos (turno_cuentas_jk.js).
// Prueba: test_cuenta_ventas.mjs.
__PARSE_CSV__
function cuentasDelMayorJK(csvHoja, crudoMonedas, crudoTurno, Date = RelojJK){
  const $ = n => ({ first: () => ({ json: n === 'Redis Leer Monedas' ? { monedas: crudoMonedas } : n === 'Redis Leer Turno Cuentas' ? { turno: crudoTurno } : { data: csvHoja } }) });
  const modo = 'mayor', memoria = {}, respaldo = {}, HORAS_RESPALDO_CUENTAS = 0, copiaVigente = () => false, gruposHoy = {};
__BLOQUE_CUENTAS__
  return { ok: cuentasBuenas(cuentasCsv), cuentas, todas: cuentasTodas, grupo: gruposHoy.ecuador || { lista: [], idx: 0 }, id: idCuentaJK,
           ecuador: cuentas.find(c => normTxt(c.Pais) === 'ecuador') || null, esEcuador: c => normTxt(c.Pais) === 'ecuador',
           turno: turnoEcJK ? idCuentaJK(turnoEcJK) : '', ultimoDia: trabajadoAntesJK(diaHoyJK), finde: esFindeEc, esBancoFinde: esBancoFindeEc };
}
const monedasDeHoyCrudo = crudo => { let v = crudo; try { if (typeof v === 'string') v = JSON.parse(v); } catch(e){ v = null; } return v && v.dia === hoyEcJK() ? v : null; };
const descartadasHoyJK = crudo => { const f = ((monedasDeHoyCrudo(crudo) || {}).cuentas || {}).ecuador; return f && Array.isArray(f.descartadas) ? f.descartadas : []; };
// La que sigue a "num" en el orden de la hoja, dentro del grupo de hoy; despues de la ultima, la primera. null si no hay otra.
// Si "num" no es del grupo de hoy (la dijeron a mano con "hoy pasa la..."), sigue la del turno.
function siguienteCuentaJK(csvHoja, crudoMonedas, num, crudoTurno){
  const h = cuentasDelMayorJK(csvHoja, crudoMonedas, crudoTurno), lista = h.grupo.lista;
  const i = lista.findIndex(c => cualCuentaJK(c.Datos) === num), desde = i === -1 ? h.grupo.idx - 1 : i;
  const yaX = descartadasHoyJK(crudoMonedas);
  let nueva = null;
  for (let j = 1; j <= lista.length && !nueva; j++){ const c = lista[(desde + j) % lista.length], n = cualCuentaJK(c.Datos); if (n !== num && yaX.indexOf(n) === -1) nueva = c; }   // primero las que no han tenido X hoy
  for (let j = 1; j <= lista.length && !nueva; j++){ const c = lista[(desde + j) % lista.length]; if (cualCuentaJK(c.Datos) !== num) nueva = c; }
  if (!nueva) return null;
  const numN = cualCuentaJK(nueva.Datos), idas = descartadasHoyJK(crudoMonedas).filter(x => x !== num).concat(num), vuelta = idas.indexOf(numN) !== -1;
  // Se conserva TODO lo demas que haya en monedasJK (monedas, lado, hoja, efectivoMayor, cuentas de otros paises); lo de otro dia ya no vale.
  const v = monedasDeHoyCrudo(crudoMonedas) || { dia: hoyEcJK(), m: {} };
  const guardar = JSON.stringify(Object.assign({}, v, { cuentas: Object.assign({}, v.cuentas, { ecuador: { id: h.id(nueva), descartadas: vuelta ? [] : idas } }) }));
  // Antes de escribir se comprueba que con eso de verdad salga esa cuenta; de ahi sale tambien con el formato y la fecha de siempre.
  const sale = cuentasDelMayorJK(csvHoja, guardar, crudoTurno).ecuador;
  if (!sale || cualCuentaJK(sale.Datos) !== numN) return null;
  // Mañana sigue la que viene despues de esta. Solo si todas las que hay entre la del turno y esta tuvieron X: si no, alguna se saltaria.
  const L = lista.length, k = (lista.indexOf(nueva) - h.grupo.idx + L) % L;
  let corr = -k; for (let j = 0; j < k; j++) if (idas.indexOf(cualCuentaJK(lista[(h.grupo.idx + j) % L].Datos)) === -1) corr = 0;
  return { texto: sale.Datos, num: numN, nombre: nombreCuentaJK(sale), vuelta, guardar, id: h.id(nueva), corr: corr || 0 };
}
// ===== LO QUE CAROLINA ESCRIBIO: "USEMOS LA DE AYER" (Kelvin, 29/12) ===== pide = lo que devolvio pideCuentaPrivadoJK (cuenta_hoy_jk.js).
// { cambia, ... } o { dice, avisa }: lo que se le contesta y, si hace falta, lo que se avisa. De viernes a domingo solo Guayaquil o Pichincha.
function cuentaPedidaJK(csvHoja, crudoMonedas, crudoTurno, usadaAyer, pide, ahora){
  const h = cuentasDelMayorJK(csvHoja, crudoMonedas, crudoTurno), si = h.todas.filter(h.esEcuador), hoyEs = h.ecuador ? 'La de hoy sigue siendo ' + nombreCuentaJK(h.ecuador) + '.' : 'Ahorita no hay cuenta de Ecuador del mayor para hoy.';
  const idAyer = idDeAyerJK(crudoTurno, usadaAyer, cuentasDelMayorJK(csvHoja, null, crudoTurno, mediodiaJK(h.ultimoDia)).turno, h.ultimoDia), deAyer = si.find(c => h.id(c) === idAyer);
  if (pide.duda) return { dice: 'No te entendí bien 🙏 Si quieres la de ayer' + (deAyer ? ' (' + nombreCuentaJK(deAyer) + ')' : '') + ', escríbeme: *usemos la de ayer*. ' + hoyEs };
  const hay = pide.ayer ? (deAyer ? [deAyer] : []) : buscarCuentaJK(si, pide.buscar);
  if (!hay.length) return pide.ayer ? { dice: 'La cuenta de ayer ya no está disponible en la hoja, no cambié nada. ' + hoyEs, avisa: 'pidió usar la cuenta de ayer, pero ya no está en SI en la hoja. No cambié nada.\n' + hoyEs }
    : { dice: 'No encontré esa cuenta entre las disponibles, no cambié nada. Dime el banco y el titular 🙏 ' + hoyEs };
  if (hay.length > 1) return { dice: 'Hay ' + hay.length + ' cuentas así, no cambié nada. ¿Cuál usamos?\n' + hay.slice(0, 8).map(c => '• ' + nombreCuentaJK(c)).join('\n') + '\nEscríbeme, por ejemplo: *usemos la que termina en ' + (nombreCuentaJK(hay[0]).match(/(\d+)$/) || ['', '1234'])[1] + '*' };
  const nueva = hay[0], id = h.id(nueva);
  if (h.finde && !h.esBancoFinde(nueva)) return { dice: (pide.ayer ? 'La de ayer' : 'Esa') + ' es ' + nombreCuentaJK(nueva) + ', y de viernes a domingo solo van Guayaquil o Pichincha. No cambié nada. ' + hoyEs,
    avisa: 'pidió usar ' + (pide.ayer ? 'la de ayer' : 'esta cuenta') + ', pero de viernes a domingo solo van Guayaquil o Pichincha y no la puse:\n' + nombreCuentaJK(nueva) + '\n\n' + hoyEs + '\nSi igual quieres esa, escribe *hoy pasa la…* en el grupo de órdenes.' };
  if (h.ecuador && h.id(h.ecuador) === id) return { dice: 'Esa ya es la cuenta de hoy: ' + nombreCuentaJK(nueva) + '. Ponle un emoji a la cuenta y la paso a VENTAS MAYOR 🙏' };
  const antes = h.ecuador ? cualCuentaJK(h.ecuador.Datos) : '', num = cualCuentaJK(nueva.Datos), v = monedasDeHoyCrudo(crudoMonedas) || { dia: hoyEcJK(), m: {} };
  const idas = descartadasHoyJK(crudoMonedas).concat(pide.rechaza && antes ? [antes] : []).filter((x, i, a) => x !== num && a.indexOf(x) === i);
  const guardar = JSON.stringify(Object.assign({}, v, { cuentas: Object.assign({}, v.cuentas, { ecuador: { id, descartadas: idas, pedida: ahora } }) }));
  const sale = cuentasDelMayorJK(csvHoja, guardar, crudoTurno).ecuador;
  if (!sale || h.id(sale) !== id) return { dice: 'No pude cambiar la cuenta, inténtalo otra vez en un minuto 🙏 ' + hoyEs };
  const repite = id === idAyer && id !== h.turno;
  return { cambia: true, texto: sale.Datos, num, id, guardar, corr: repite ? 1 : 0, repite, nombre: nombreCuentaJK(nueva), vieja: h.ecuador ? nombreCuentaJK(h.ecuador) : '' };
}
