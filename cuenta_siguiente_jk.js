// ===== LA X DE CAROLINA PASA A LA CUENTA QUE SIGUE (Kelvin, 28/12) =====
// "Si es la X es porque la cuenta no sirve, entonces el bot deberia pasarle la que sigue". UNICO sitio de esta regla; la copia build_operadoras
// (necesita cuenta_ventas_mayor.js, disponibilidad_jk.js y cuenta_hoy_jk.js). El reparto NO se repite aqui: __BLOQUE_CUENTAS__ es el bloque
// "CUENTAS con ROTACION DIARIA" de build_ia_atencion.ps1, copiado al construir; solo se le agrega que diga el grupo del dia (gruposHoy).
// La siguiente queda en monedasJK, igual que "hoy pasa la...": por eso los clientes del mayor tambien la reciben. Al otro dia, el turno normal.
// Prueba: test_cuenta_ventas.mjs.
__PARSE_CSV__
function cuentasDelMayorJK(csvHoja, crudoMonedas){
  const $ = n => ({ first: () => ({ json: n === 'Redis Leer Monedas' ? { monedas: crudoMonedas } : { data: csvHoja } }) });
  const modo = 'mayor', memoria = {}, respaldo = {}, HORAS_RESPALDO_CUENTAS = 0, copiaVigente = () => false, gruposHoy = {};
__BLOQUE_CUENTAS__
  return { ok: cuentasBuenas(cuentasCsv), cuentas, todas: cuentasTodas, grupo: gruposHoy.ecuador || { lista: [], idx: 0 }, id: idCuentaJK,
           ecuador: cuentas.find(c => normTxt(c.Pais) === 'ecuador') || null, esEcuador: c => normTxt(c.Pais) === 'ecuador' };
}
const monedasDeHoyCrudo = crudo => { let v = crudo; try { if (typeof v === 'string') v = JSON.parse(v); } catch(e){ v = null; } return v && v.dia === hoyEcJK() ? v : null; };
const descartadasHoyJK = crudo => { const f = ((monedasDeHoyCrudo(crudo) || {}).cuentas || {}).ecuador; return f && Array.isArray(f.descartadas) ? f.descartadas : []; };
// La que sigue a "num" en el orden de la hoja, dentro del grupo de hoy; despues de la ultima, la primera. null si no hay otra.
// Si "num" no es del grupo de hoy (la dijeron a mano con "hoy pasa la..."), sigue la del turno.
function siguienteCuentaJK(csvHoja, crudoMonedas, num){
  const h = cuentasDelMayorJK(csvHoja, crudoMonedas), lista = h.grupo.lista;
  const i = lista.findIndex(c => cualCuentaJK(c.Datos) === num), desde = i === -1 ? h.grupo.idx - 1 : i;
  let nueva = null;
  for (let j = 1; j <= lista.length && !nueva; j++){ const c = lista[(desde + j) % lista.length]; if (cualCuentaJK(c.Datos) !== num) nueva = c; }
  if (!nueva) return null;
  const numN = cualCuentaJK(nueva.Datos), idas = descartadasHoyJK(crudoMonedas).filter(x => x !== num).concat(num), vuelta = idas.indexOf(numN) !== -1;
  // Se conserva TODO lo demas que haya en monedasJK (monedas, lado, hoja, efectivoMayor, cuentas de otros paises); lo de otro dia ya no vale.
  const v = monedasDeHoyCrudo(crudoMonedas) || { dia: hoyEcJK(), m: {} };
  const guardar = JSON.stringify(Object.assign({}, v, { cuentas: Object.assign({}, v.cuentas, { ecuador: { id: h.id(nueva), descartadas: vuelta ? [] : idas } }) }));
  // Antes de escribir se comprueba que con eso de verdad salga esa cuenta; de ahi sale tambien con el formato y la fecha de siempre.
  const sale = cuentasDelMayorJK(csvHoja, guardar).ecuador;
  if (!sale || cualCuentaJK(sale.Datos) !== numN) return null;
  return { texto: sale.Datos, num: numN, nombre: nombreCuentaJK(sale), vuelta, guardar };
}
