// ===== EL EFECTIVO DE VENEZUELA, POR CIUDAD (detal, Kelvin, 31/12: "que el bot entienda completamente por ciudad") =====
// UNICO sitio: efectivo_ciudad_jk.js. Lo copia build_ia_atencion (los nodos principales y la calculadora).
// En la hoja hay una fila por ciudad ("Merida-Efectivo Venezuela" con "El Vigia" en Ciudades). De que estado es cada ciudad que no
// esta en la hoja (Tovar -> Mérida) sale de build_mayor.ps1 (ESTADO_DE_CIUDAD), al construir.
__ESTADO_DE_CIUDAD__
const llanoLugarJK = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\bpto\.?\s+/g, 'puerto ').replace(/[^a-z ]+/g, ' ').replace(/\b(?:edo|estado|ciudad de|venezuela|vzla)\b/g, ' ').replace(/\s+/g, ' ').trim();
const estadoDeFilaJK = f => llanoLugarJK(String(f.nombre || '').replace(/efectivo\s+ven(?:ezuela)?/i, ' '));
const ciudadesDeFilaJK = f => String(f.ciudades || f.ciudad || '').split(/[,;/]+/).map(c => c.replace(/\+.*$|domicilio.*$|\(.*?\)/gi, '').trim()).filter(Boolean);
const lugarDeFilaJK = f => ciudadesDeFilaJK(f).join(', ') || String(f.nombre || '').replace(/[\s-]*efectivo\s+ven(?:ezuela)?[\s-]*/i, '').trim();
const esEfectivoJK = f => /efectivo venezuela/i.test(String((f && f.nombre) || ''));
const apagadaJK = f => f.activo === 'no' || f.activo === 'recibo';
// Las filas de la hoja que atienden ese lugar: primero la ciudad, despues el estado, y al final el estado al que pertenece. [] = no se sabe.
function filasDeLugarJK(filas, lugar){
  const ef = (filas || []).filter(esEfectivoJK), c = llanoLugarJK(lugar), tiene = (t, x) => !!x && (' ' + t + ' ').indexOf(' ' + x + ' ') !== -1;
  if (!c) return [];
  const porCiudad = ef.filter(f => ciudadesDeFilaJK(f).map(llanoLugarJK).some(x => tiene(c, x) || (c.length >= 4 && tiene(x, c))));
  if (porCiudad.length) return porCiudad;
  const porEstado = ef.filter(f => tiene(c, estadoDeFilaJK(f)));
  if (porEstado.length) return porEstado;
  const k = Object.keys(ESTADO_DE_CIUDAD).find(x => tiene(c, x));
  return k ? ef.filter(f => tiene(estadoDeFilaJK(f), ESTADO_DE_CIUDAD[k]) || ciudadesDeFilaJK(f).map(llanoLugarJK).indexOf(ESTADO_DE_CIUDAD[k]) !== -1) : [];
}
const llaveFilaJK = f => llanoLugarJK(f.nombre) + '|' + llanoLugarJK(f.ciudades || f.ciudad);
// Si hoy no hay efectivo en ese lugar: { id, nombre, filas, hoja } (para espera_moneda_jk.js). null = si hay, o no se sabe.
// Sin ciudad, solo si esta apagado en todas.
function efectivoSinJK(filas, lugar){
  const suyas = lugar ? filasDeLugarJK(filas, lugar) : (filas || []).filter(esEfectivoJK);
  if (!suyas.length || !suyas.every(apagadaJK)) return null;
  return { id: 'EFECTIVO|' + (lugar || ''), nombre: 'efectivo en ' + (lugar || 'Venezuela'), filas: suyas.map(llaveFilaJK), hoja: true };
}
