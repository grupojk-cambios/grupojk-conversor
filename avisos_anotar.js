// ===== ANOTAR UNA CONSULTA =====
// Corre una vez por consulta (dentro del ciclo "de una en una"): junta sus filas y anota si se pudo leer. PLAN = el nodo con la lista.
// Hace falta porque una tabla vacia y una consulta fallida llegan casi igual, y no son lo mismo: "0" contra "no se pudo leer".
const consulta = ($(PLAN).all()[$runIndex] || {}).json || {};
const llegaron = $input.all().map(i => i.json || {});
const filas = llegaron.filter(f => Object.keys(f).some(x => x.startsWith('k_')));
const malo = llegaron.find(f => f.error || (f.message && !filas.includes(f)));
// Las filas traen su marca k_<clave>: si no es la de esta consulta, algo se cruzo y no se da por leida.
const suya = filas.every(f => Object.keys(f).includes('k_' + consulta.clave));
const ok = Boolean(consulta.clave) && !malo && suya;
return [{ json: { clave: consulta.clave || '', ok, filas: ok ? filas : [], error: malo ? String((malo.error && malo.error.message) || malo.error || malo.message).slice(0, 300) : (suya ? '' : 'filas de otra consulta') } }];
