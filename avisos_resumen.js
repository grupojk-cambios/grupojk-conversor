// ===== ARMAR RESUMEN PARA LA IA =====
// Todas las sumas se hacen AQUI, con codigo; la IA solo lee y redacta. Si algo no se pudo leer, se dice (nunca se rellena con cero).
const p = $('Entender Pedido').first().json;
const r = p.rango;
const filas = nodo => { try { return $(nodo).all().map(i => i.json || {}); } catch(e){ return null; } };   // null = ese nodo no corrio
const crudas = { bot: filas('Filas del Bot'), conta: filas('Filas de Contabilidad') };
// Cada item es UNA consulta ya anotada: { clave, ok, filas }. Lo que no llego con ok=true NO se leyo: jamas se cuenta como cero.
const T = {}, LEIDAS = new Set();
for (const cual of ['bot', 'conta']) for (const c of (crudas[cual] || [])){
  if (!c.clave || c.ok !== true) continue;
  LEIDAS.add(c.clave);
  T[c.clave] = (c.filas || []).map(f => Object.assign({ _id: f['k_' + c.clave] }, f));
}
const de = k => T[k] || [];
// Una pregunta de un solo tema lee solo lo suyo (p.claves). Lo que no se pidio ni se menciona: no es un fallo.
const pedida = k => !p.claves || p.claves.includes(k);
const n2 = v => (Math.round((Number(v) || 0) * 100) / 100);
const usd = v => n2(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + '$';
const cant = (v, m) => n2(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' ' + (m || '');
const sinT = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const suma = (l, f) => l.reduce((a, x) => a + (Number(f(x)) || 0), 0);
const agrupar = (l, f) => { const g = {}; for (const x of l){ const k = f(x); (g[k] = g[k] || []).push(x); } return g; };
const diaEc = s => { const d = Date.parse(s); return isNaN(d) ? String(s || '').slice(0, 10) : new Date(d - 5 * 3600000).toISOString().slice(0, 10); };
const horaEc = s => { const d = Date.parse(s); return isNaN(d) ? '' : new Date(d - 5 * 3600000).toISOString().slice(5, 16).replace('T', ' '); };
// Nada de numeros largos (cuentas, telefonos, cedulas) hacia la IA
const limpio = s => String(s || '').replace(/\s+/g, ' ').replace(/\d[\d\s-]{6,}\d/g, x => { const d = x.replace(/\D/g, ''); return d.length >= 8 ? '…' + d.slice(-4) : x; }).trim().slice(0, 90);
const t = ' ' + sinT(p.texto + ' ' + (p.citado || '')).replace(/[^a-z0-9\s]+/g, ' ').replace(/\s+/g, ' ') + ' ';
const habla = re => re.test(t);
const nombres = (p.nombres || []).map(sinT);
// ¿Esta fila es de quien preguntan? Con todas las palabras del nombre.
const esDe = s => { const x = ' ' + sinT(s) + ' '; return nombres.length > 0 && nombres.every(n => x.indexOf(n) !== -1); };
const variosDias = r.desde !== r.hasta;
const L = [];
const tit = (s, ...claves) => { if (!claves.length || claves.some(pedida)) L.push('', '## ' + s); };
const lista = (l, max, f) => { l.slice(0, max).forEach(x => L.push('- ' + f(x))); if (l.length > max) L.push('- (y ' + (l.length - max) + ' más que no se muestran; los totales SÍ los incluyen)'); };
const leido = (que, ...claves) => { if (!claves.every(pedida)) return false; if (claves.every(k => LEIDAS.has(k))) return true; L.push(que + ': NO SE PUDO LEER (no es cero: no hay dato).'); return false; };
const porDia = (l, fDia, fTxt) => { if (variosDias) for (const [d, x] of Object.entries(agrupar(l, fDia)).sort()) L.push('- ' + d + ': ' + fTxt(x)); };

L.push('HOY es ' + p.hoyTxt + ', hora ' + p.horaTxt + ' de Ecuador.');
L.push('DIAS CONSULTADOS: ' + (variosDias ? 'del ' + r.desde + ' al ' + r.hasta : r.desde + (r.desde === p.hoy ? ' (hoy, el día no ha terminado)' : ''))
  + (r.dicho ? '' : '. La pregunta no dijo fecha: se usó HOY para lo que es por día.') + (r.recortado ? ' OJO: pidieron más tiempo, solo se consultan 2 meses.' : ''));

const nombreGrupo = {}; de('grupos').forEach(g => { nombreGrupo[g._id] = g.nombre; });
const clientes = de('grupos').filter(g => g.tipo === 'cliente' && g.activo !== false);

// ---------- alguien por su nombre: todo lo suyo, primero ----------
if (nombres.length){
  const S = [];
  for (const g of de('grupos').filter(g => esDe(g.nombre))) {
    S.push('Grupo del mayor "' + g.nombre + '" (' + g.tipo + (g.activo === false ? ', inactivo' : '') + '): paga por ' + (g.forma_pago || 'sin definir') + ', fiado ' + (g.permite_fiado ? 'permitido' + (g.limite_fiado_usd ? ' hasta ' + usd(g.limite_fiado_usd) : '') : 'NO permitido'));
    const s = de('saldos').find(x => x._id === g._id);
    if (s) S.push('Saldo corrido según el bot de ' + g.nombre + ': ' + (Number(s.saldo_corrido) < 0 ? 'DEBE ' + usd(-s.saldo_corrido) : 'a favor ' + usd(s.saldo_corrido)));
  }
  for (const d of de('diario').filter(d => esDe(d.cliente_nombre || nombreGrupo[d._id]))) S.push('Mayor ' + d.dia + ' ' + (nombreGrupo[d._id] || d.cliente_nombre) + ': pagó ' + usd(d.pagado) + ', pidió ' + usd(d.pedido) + (Number(d.ajustes) ? ', ajustes ' + usd(d.ajustes) : ''));
  for (const o of de('buscadetal').slice(0, 15)) S.push('Detal ' + horaEc(o.creado) + ' ' + limpio(o.nombre_cliente) + ': depósito ' + usd(o.monto_deposito) + ', estado ' + o.estado);
  for (const o of de('busca').slice(0, 15)) S.push('Pedido del mayor donde aparece ese nombre, ' + horaEc(o.creado) + ', cliente ' + limpio(o.cliente_nombre) + ': ' + o.tipo + ' ' + (o.pais || o.banco || '') + ' ' + (o.monto_usd ? usd(o.monto_usd) : 'sin monto en $') + ', estado ' + o.estado);
  for (const v of de('buscarst').slice(0, 15)) S.push('RST ' + horaEc(v.recibido_en) + ' ' + limpio(v.resumen) + ': ' + v.cobro + (v.cobrado_por_nombre ? ' por ' + v.cobrado_por_nombre : ''));
  for (const c of de('cobradores').filter(c => esDe(c.cobrador_nombre))) S.push('Cobrador ' + c.cobrador_nombre + ': cobrado ' + usd(c.cobrado) + ', entregado ' + usd(c.entregado) + ', le falta entregar ' + usd(c.debe_entregar));
  for (const m of ['mayor', 'detal']){
    const M = 'Contabilidad ' + m.toUpperCase() + ': ';
    for (const d of de(m + '_deudores').filter(d => esDe(d.client_name))) S.push(M + limpio(d.client_name) + (Number(d.current_debt) < 0 ? ' tiene a favor ' + usd(-d.current_debt) : ' DEBE ' + usd(d.current_debt)));
    for (const d of de(m + '_proveedores').filter(d => esDe(d.name))) S.push(M + 'proveedor ' + limpio(d.name) + ', deuda registrada ' + usd(d.current_debt_usd));
    for (const d of de(m + '_cuentas').filter(d => esDe(d.name))) S.push(M + 'cuenta ' + limpio(d.name) + ' tiene ' + cant(d.current_balance, d.currency));
    for (const [que, clave, monto] of [['ventas', '_buscaventas', 'total_to_pay'], ['abonos', '_buscaabonos', 'amount']]){
      const v = de(m + clave), er = v.filter(x => x.date >= r.desde && x.date <= r.hasta);
      if (v.length) S.push(M + que + ' de ' + [...new Set(v.map(x => limpio(x.client_name)))].slice(0, 5).join(', ') + ': en los últimos 30 días ' + v.length + ' por ' + usd(suma(v, x => x[monto])) + '; en los días consultados ' + er.length + ' por ' + usd(suma(er, x => x[monto])) + '. Las últimas: ' + v.slice(0, 5).map(x => x.date + ' ' + usd(x[monto])).join(', '));
    }
    for (const e of de(m + '_empleados').filter(e => esDe(e.name))) S.push(M + 'empleado ' + e.name + ', ' + (e.position || '') + ', sueldo base ' + cant(e.base_salary, e.salary_currency) + ' ' + (e.payment_frequency || ''));
    const nom = de(m + '_nomina').filter(e => esDe(e.employee_name)); if (nom.length) S.push(M + 'pagos de nómina en esos días: ' + usd(suma(nom, x => x.amount_usd)) + ' en ' + nom.length + ' pagos');
  }
  tit('LO QUE HAY SOBRE "' + (p.nombres || []).join(' ') + '"');
  const buscadas = ['grupos', 'saldos', 'diario', 'busca', 'buscadetal', 'buscarst', 'cobradores'].concat(crudas.conta === null ? [] : ['mayor', 'detal'].flatMap(m => ['_deudores', '_proveedores', '_cuentas', '_buscaventas', '_buscaabonos', '_empleados', '_nomina'].map(k => m + k)));
  if (S.length) lista(S, 60, x => x);
  const sinLeer = buscadas.filter(k => pedida(k) && !LEIDAS.has(k));
  if (sinLeer.length) L.push('Parte de los datos sobre esto NO SE PUDO LEER (' + sinLeer.join(', ') + '): puede faltar información.');
  else if (!S.length) L.push('Nadie se llama así en los datos. Solo si la pregunta es sobre esa persona, dilo. Si es una palabra mal escrita, no la menciones y contesta la pregunta con los DATOS y la CONVERSACION RECIENTE.');
}

// ---------- operacion (bot) ----------
if (crudas.bot !== null){
  tit('OPERACION MAYOR (lo que registró el bot en WhatsApp)', 'opmayor', 'saldos');
  const om = de('opmayor'), di = de('diario');
  if (leido('Pedidos y retiros del mayor', 'opmayor')){
  L.push('Pedidos y retiros: ' + om.length + '. ' + Object.entries(agrupar(om, x => x.tipo)).map(([k, x]) => k + ' ' + x.length).join(', '));
  if (om.length){
    L.push('Por estado: ' + Object.entries(agrupar(om, x => x.estado)).map(([k, x]) => k + ' ' + x.length).join(', '));
    L.push('Por país o banco: ' + Object.entries(agrupar(om, x => x.pais || x.banco || 'sin dato')).sort((a, b) => b[1].length - a[1].length).slice(0, 15).map(([k, x]) => k + ' ' + x.length).join(', '));
  }
  porDia(om, x => diaEc(x.creado), x => x.length + ' pedidos y retiros');
  }
  if (leido('Dinero anotado de clientes del mayor', 'diario')){
  L.push('Dinero anotado de clientes: pagaron ' + usd(suma(di, x => x.pagado)) + ', pidieron ' + usd(suma(di, x => x.pedido)));
  porDia(di, x => x.dia, x => 'pagaron ' + usd(suma(x, y => y.pagado)) + ', pidieron ' + usd(suma(x, y => y.pedido)));
  const tops = Object.entries(agrupar(di, x => nombreGrupo[x._id] || x.cliente_nombre || '?')).map(([k, x]) => [k, suma(x, y => y.pedido), suma(x, y => y.pagado)]).sort((a, b) => b[1] - a[1]);
  if (tops.length){ L.push('Clientes que más pidieron en esos días:'); lista(tops, 15, x => x[0] + ': pidió ' + usd(x[1]) + ', pagó ' + usd(x[2])); }
  }
  const deben = de('saldos').filter(s => Number(s.saldo_corrido) < -0.5), favor = de('saldos').filter(s => Number(s.saldo_corrido) > 0.5);
  if (leido('Saldos según el bot', 'saldos')){
  L.push('SALDOS SEGUN EL BOT (ahora): ' + deben.length + ' clientes deben en total ' + usd(-suma(deben, x => x.saldo_corrido)) + '; ' + favor.length + ' tienen a favor ' + usd(suma(favor, x => x.saldo_corrido)));
  if (habla(/\b(sald|deb|deud|fiad|favor|cobrar)/)) lista(deben, 40, x => (nombreGrupo[x._id] || x._id) + ' debe ' + usd(-x.saldo_corrido));
  }
  if (leido('Lista de clientes del mayor', 'grupos')) L.push('Clientes activos del mayor: ' + clientes.length + '. Con fiado permitido: ' + (clientes.filter(g => g.permite_fiado).map(g => g.nombre).join(', ') || 'ninguno'));
  if (habla(/\bclientes?\b/) && habla(/\b(cuales|quienes|lista|nombres|todos)\b/)) L.push('Lista: ' + clientes.map(g => g.nombre).join(', '));

  tit('RETIROS (RST) Y COBRADORES DEL MAYOR', 'rst');
  // En la misma tabla el bot anota tambien los gastos ("COBROS -11$") y las entregas ("COBROS ENTREGA -7000$") de los cobradores:
  // NO son RST. Los gastos salen en su linea; las entregas, abajo, de su propia tabla.
  const montoRst = v => { const m = String(v.resumen || '').match(/(-?\d+(?:\.\d+)?)\s*\$/), x = m ? Number(m[1]) : 0; return Math.abs(x) <= 100000 ? x : 0; };
  const esEntrega = v => /^COBROS\s+ENTREGA\b/i.test(String(v.resumen || '')), esGasto = v => !esEntrega(v) && montoRst(v) < 0;
  const esRst = v => !esEntrega(v) && !esGasto(v);
  if (leido('RST', 'rst')){
    const rs = de('rst').filter(esRst), gastosC = de('rst').filter(esGasto);
    const con = (l, ...e) => l.filter(v => e.includes(v.cobro)), tot = l => l.length + ' (' + usd(suma(l, montoRst)) + ')';
    const txt = l => l.length + ' RST por ' + usd(suma(l, montoRst)) + '; cobrados ' + tot(con(l, 'cobrado')) + ', pendientes ' + tot(con(l, 'pendiente')) + ', con problema ' + tot(con(l, 'no_cobrado', 'verificar', 'danado')) + ', vencidos sin cobrar ' + tot(con(l, 'vencido'));
    L.push('TOTAL RST recibidos en los días consultados: ' + txt(rs));
    for (const [b, x] of Object.entries(agrupar(rs, y => y.banco)).sort()) L.push('- ' + b + ': ' + txt(x));
    if (gastosC.length) L.push('Gastos anotados por los cobradores en esos días: ' + gastosC.length + ' por ' + usd(-suma(gastosC, montoRst)));
  }
  // (21/12, Kelvin: "yo solo le pedi los rst de hoy") por cobrar = los de los dias consultados. Los atrasados, solo si los piden.
  // "Cliente Prueba · GUAYAQUIL 500$" lo publico el bot y trae el cliente; "GUAYAQUIL 500$" lo pego alguien a mano en el grupo del banco.
  const conCliente = v => /^.+ · /.test(String(v.resumen || ''));
  const duenio = v => {
    if (conCliente(v) || v.banco === 'cobros') return '';
    const par = de('rst').filter(x => x !== v && conCliente(x) && x.banco === v.banco && montoRst(x) > 0 && montoRst(x) === montoRst(v) && Math.abs(Date.parse(x.recibido_en) - Date.parse(v.recibido_en)) <= 2 * 3600000);
    return ' [sin cliente anotado' + (v.origen === 'manual' ? ': lo pegaron a mano en el grupo del banco' : '') + (par.length ? '. PUEDE ser el mismo de ' + par.map(x => limpio(x.resumen) + ', ' + horaEc(x.recibido_en) + ', ' + x.cobro).join(' o ') + '; no está confirmado' : '') + ']';
  };
  const ponerPend = (que, l) => {
    const venc = l.filter(v => Date.parse(v.vence_en) < Date.parse(p.ahora));
    L.push(que + ': ' + l.length + ' por ' + usd(suma(l, montoRst)));
    lista(l, 25, v => limpio(v.resumen) + duenio(v) + ' (llegó ' + horaEc(v.recibido_en) + ', ' + (venc.includes(v) ? 'venció ' : 'vence ') + horaEc(v.vence_en) + ')');
  };
  if (LEIDAS.has('rst')) ponerPend('RST POR COBRAR ' + (r.desde === p.hoy ? 'DE HOY' : 'de los días consultados'), de('rst').filter(v => esRst(v) && v.cobro === 'pendiente'));
  if (habla(/\b(tod[oa]s|atrasad[oa]s?|vencid[oa]s?|vencieron|viej[oa]s?|anteriores|acumulad[oa]s?)\b/) && leido('RST atrasados', 'rstpend'))
    ponerPend('RST ATRASADOS por cobrar (de días anteriores, última semana)', de('rstpend').filter(v => esRst(v) && diaEc(v.recibido_en) < r.desde));
  leido('Caja de los cobradores', 'cobradores'); leido('Cortes', 'cortes'); leido('Entregas de efectivo', 'entregas');
  if (de('cobradores').length){ L.push('Caja de cada cobrador (acumulado hasta ahora):'); lista(de('cobradores'), 20, c => (c.cobrador_nombre || 'sin nombre') + ': cobrado ' + usd(c.cobrado) + ', entregado ' + usd(c.entregado) + ', le falta entregar ' + usd(c.debe_entregar)); }
  if (de('cortes').length){ L.push('Cortes en esos días: ' + de('cortes').length + ' por ' + usd(suma(de('cortes'), x => x.total_usd))); lista(de('cortes').slice(-20), 20, c => horaEc(c.hasta) + ' ' + (c.cobrador_nombre || '') + ' ' + (c.n_rst || 0) + ' RST, ' + usd(c.total_usd)); }
  if (de('entregas').length){ L.push('Entregas de efectivo en esos días: ' + usd(suma(de('entregas'), x => x.monto_usd))); lista(de('entregas').slice(-20), 20, c => horaEc(c.fecha) + ' ' + (c.cobrador_nombre || '') + ' entregó ' + usd(c.monto_usd)); }

  tit('OPERACION DETAL (lo que registró el bot en WhatsApp)', 'opdetal');
  const od = de('opdetal');
  if (leido('Operaciones de detal', 'opdetal')){
  L.push('Operaciones: ' + od.length + '. ' + Object.entries(agrupar(od, x => x.estado)).map(([k, x]) => k + ' ' + x.length + ' (' + usd(suma(x, y => y.monto_deposito)) + ')').join(', '));
  porDia(od, x => diaEc(x.creado), x => x.length + ' operaciones, enviadas ' + x.filter(y => y.estado === 'enviada').length + ' por ' + usd(suma(x.filter(y => y.estado === 'enviada'), y => y.monto_deposito)));
  const abiertas = od.filter(x => ['pendiente', 'en_espera', 'en_proceso'].indexOf(x.estado) !== -1);
  if (abiertas.length){ L.push('Sin terminar:'); lista(abiertas.slice(-25), 25, x => horaEc(x.creado) + ' ' + limpio(x.nombre_cliente) + ' ' + usd(x.monto_deposito) + ' ' + x.estado); }
  }
  if (leido('Clientes de detal', 'clientesdetal')) L.push('Clientes de detal registrados en el bot: ' + de('clientesdetal').length);

  if (habla(/\b(tasas?|cambio|precio|subi|baj|colombia|peru|venezuela|chile|argentina|brasil)/) && de('tasas').length){
    tit('ULTIMAS TASAS ANOTADAS (historial, 14 días)');
    for (const [pais, x] of Object.entries(agrupar(de('tasas'), y => y.pais))){
      const u = x[x.length - 1], a = x.filter(y => Number(y.tasa_detal) !== Number(u.tasa_detal)).pop() || null;      // la foto de cada noche repite la misma tasa
      L.push('- ' + pais + ' (' + horaEc(u.creado) + '): detal ' + (u.tasa_detal || '-') + ', mayor por cuenta ' + (u.tasa_mayor_cuenta || '-') + ', mayor RST ' + (u.tasa_mayor_rst || '-') + ', mayor 1000$+ ' + (u.tasa_mayor_1000 || '-') + (a ? '. Antes: detal ' + (a.tasa_detal || '-') : ''));
    }
  }
}

// ---------- contabilidad ----------
if (crudas.conta === null) { tit('CONTABILIDAD'); L.push('El sistema contable todavía NO está conectado a este bot: no hay datos de ganancias, gastos, sueldos ni cuentas. Si preguntan por eso, dilo así.'); }
else {
  for (const m of ['mayor', 'detal']){
    const g = k => de(m + '_' + k), enRango = x => x.date >= r.desde && x.date <= r.hasta, hay = (que, ...k) => leido(que, ...k.map(x => m + '_' + x));
    tit('CONTABILIDAD ' + m.toUpperCase() + ' (sistema contable)', m + '_reportes', m + '_deudores');
    // El reporte de un dia puede repetirse: vale el ultimo. Si ese dia solo hay cierre, vale el cierre.
    const cerrados = {};
    g('cierres').forEach(c => { cerrados[c.date] = { neta: Number(c.net_profit_day), porCobrar: c.total_debtors_usd }; });
    g('reportes').forEach(c => { cerrados[c.date] = Object.assign({}, cerrados[c.date], { neta: Number(c.ganancia_neta), det: c.ganancia, cuadra: c.cuadra }); });
    // Si despues del cierre corrigieron o borraron ventas, la ganancia del cierre ya no es la buena: se avisa.
    const cambio = (d, c) => {
      const x = g('ventas').filter(y => y.date === d), ahora = suma(x, y => y.net_profit);
      return c.det && enRango({ date: d }) && LEIDAS.has(m + '_ventas') && Math.abs(ahora - Number(c.det.regionales || 0)) > 1 ? ' OJO: las ventas de ese día cambiaron después del cierre; hoy suman ganancia de ' + usd(ahora) + ' antes de gastos, así que la neta del cierre no es confiable' : '';
    };
    const txtCierre = (d, c) => d + ': ganancia neta ' + usd(c.neta) + (c.det ? ' (ventas ' + usd(c.det.regionales) + ', cripto ' + usd(c.det.cripto) + ', remesas ' + usd(c.det.remesas) + ', ingresos extra ' + usd(c.det.ingresos_extra) + ', gastos -' + usd(c.det.gastos) + ')' : '') + (c.cuadra === false ? ' NO CUADRÓ' : '') + cambio(d, c);
    const dias = Object.keys(cerrados).sort(), dr = dias.filter(d => d >= r.desde && d <= r.hasta);
    if (!hay('Cierres y ganancia neta', 'cierres', 'reportes')) { /* ya quedo dicho */ }
    else if (dr.length){
      L.push('GANANCIA NETA del ' + m.toUpperCase() + ' en los días cerrados (' + dr.length + '): ' + usd(suma(dr, d => cerrados[d].neta)));
      lista(dr, 62, d => txtCierre(d, cerrados[d]));
    } else L.push('El ' + m.toUpperCase() + ' no tiene cierre hecho en ningún día consultado.' + (dias.length ? ' Último cierre: ' + txtCierre(dias[dias.length - 1], cerrados[dias[dias.length - 1]]) : ''));
    const v = g('ventas').filter(enRango), cr = g('cripto').filter(enRango);
    if (hay('Ventas', 'ventas')){
    L.push('Ventas anotadas: ' + v.length + ' por ' + usd(suma(v, x => x.total_to_pay)) + ', ganancia de esas ventas ANTES de gastos ' + usd(suma(v, x => x.net_profit)));
    for (const [mon, x] of Object.entries(agrupar(v, y => y.currency))) L.push('- en ' + mon + ': ' + x.length + ' ventas por ' + usd(suma(x, y => y.total_to_pay)) + ', ganancia ' + usd(suma(x, y => y.net_profit)));
    porDia(v, x => x.date, x => x.length + ' ventas por ' + usd(suma(x, y => y.total_to_pay)) + ', ganancia antes de gastos ' + usd(suma(x, y => y.net_profit)));
    }
    if (hay('Ventas de cripto', 'cripto') && cr.length) L.push('Ventas de cripto/dólar: ' + cr.length + ', ganancia ' + usd(suma(cr, x => x.net_profit)));
    if (v.length && habla(/\b(client|quien|mejor|mas)/)){ L.push('Clientes con más ventas:'); lista(Object.entries(agrupar(v, x => limpio(x.client_name))).map(([k, x]) => [k, x.length, suma(x, y => y.total_to_pay), suma(x, y => y.net_profit)]).sort((a, b) => b[2] - a[2]), 12, x => x[0] + ': ' + x[1] + ' ventas, ' + usd(x[2]) + ', ganancia ' + usd(x[3])); }
    // Gastos e ingresos: el sistema contable anota en la nota la moneda y su valor en dolares: "[MON:VES|USD:0.46]".
    // Sin esa marca solo se toma como dolares si la cuenta es en dolares; lo demas se dice aparte (no se mezclan monedas).
    const monedaDe = {}; g('cuentas').forEach(c => { monedaDe[c._id] = c.currency; });
    const mv = g('movimientos').filter(enRango).map(x => {
      const k = String(x.notes || '').match(/\[MON:([A-Z]+)\|USD:(-?[\d.]+)\]/), mon = k ? k[1] : monedaDe[x.account_id];
      return Object.assign({}, x, { mon: mon || '?', enUsd: k ? Number(k[2]) : (mon === 'USD' || mon === 'USDT' ? Number(x.amount) : null) });
    });
    if (!hay('Gastos e ingresos', 'movimientos', 'cuentas')) { /* ya quedo dicho */ }
    else if (mv.length){
      const real = mv.filter(x => x.category !== 'DINERO APARTE'), sinUsd = mv.filter(x => x.enUsd === null);
      L.push('GASTOS en dólares: ' + usd(suma(real.filter(x => x.type === 'egreso'), x => x.enUsd)) + '; INGRESOS EXTRA: ' + usd(suma(real.filter(x => x.type === 'ingreso'), x => x.enUsd)) + ' (sin contar DINERO APARTE, igual que el cierre)' + (sinUsd.length ? '. OJO: ' + sinUsd.length + ' movimientos no tienen su valor en dólares y no están sumados' : ''));
      lista(Object.entries(agrupar(mv, x => x.type + ' ' + x.category)).sort(), 30, ([k, x]) => k + ': ' + usd(suma(x, y => y.enUsd)) + ' en ' + x.length + ' movimientos');
      porDia(real.filter(x => x.type === 'egreso'), x => x.date, x => 'gastos ' + usd(suma(x, y => y.enUsd)));
      if (habla(/\b(gast|ingres|egres|pagamos|detalle|que se)/)) { L.push('Detalle:'); lista(mv.slice(-40), 40, x => x.date + ' ' + x.type + ' ' + x.category + ': ' + limpio(x.description) + ' ' + cant(x.amount, x.mon) + (x.enUsd !== null && x.mon !== 'USD' ? ' = ' + usd(x.enUsd) : '')); }
    } else L.push('Sin gastos ni ingresos anotados en esos días.');
    // Sin cierre: la misma cuenta que hace el cierre (ventas + cripto + ingresos extra - gastos), dicha como aproximada.
    if (!dr.length && (v.length || cr.length || mv.length) && ['cierres', 'reportes', 'ventas', 'cripto', 'movimientos', 'cuentas'].every(k => LEIDAS.has(m + '_' + k)) && !mv.some(x => x.enUsd === null)){
      const real = mv.filter(x => x.category !== 'DINERO APARTE'), tot = tipo => suma(real.filter(x => x.type === tipo), x => x.enUsd);
      const antes = suma(v, x => x.net_profit) + suma(cr, x => x.net_profit);
      L.push('GANANCIA APROXIMADA del ' + m.toUpperCase() + ' (sin cierre): ' + usd(antes) + ' de ventas + ' + usd(tot('ingreso')) + ' de ingresos extra - ' + usd(tot('egreso')) + ' de gastos = ' + usd(antes + tot('ingreso') - tot('egreso')));
    }
    hay('Servicios pagados', 'servicios'); hay('Nómina pagada', 'nomina'); hay('Empleados', 'empleados'); hay('Abonos de clientes', 'abonos'); hay('Compras a proveedores', 'compras'); hay('Saldo con proveedores', 'proveedores'); hay('Gastos fijos', 'fijos'); hay('Préstamos', 'prestamos');
    if (g('servicios').length) L.push('Servicios pagados: ' + usd(suma(g('servicios'), x => x.amount_usd)) + ' (' + g('servicios').map(x => limpio(x.category + ' ' + (x.description || '')) + ' ' + usd(x.amount_usd)).slice(0, 12).join('; ') + ')');
    if (g('nomina').length) L.push('Nómina pagada en esos días: ' + usd(suma(g('nomina'), x => x.amount_usd)) + ' (' + Object.entries(agrupar(g('nomina'), x => x.employee_name)).map(([k, x]) => k + ' ' + usd(suma(x, y => y.amount_usd))).join('; ') + ')');
    if (g('empleados').length && habla(/\b(emplead|sueld|salari|nomin|equipo|trabaja|quien)/)) L.push('Empleados: ' + g('empleados').map(e => e.name + ' (' + (e.position || '') + ', base ' + cant(e.base_salary, e.salary_currency) + ' ' + (e.payment_frequency || '') + ')').join('; '));
    const deud = g('deudores').filter(d => Number(d.current_debt) > 0.5), aFavor = g('deudores').filter(d => Number(d.current_debt) < -0.5);
    if (hay('Por cobrar (deudores)', 'deudores')){
    L.push('POR COBRAR (ahora): ' + deud.length + ' clientes deben ' + usd(suma(deud, x => x.current_debt)) + (aFavor.length ? '; ' + aFavor.length + ' con saldo a favor ' + usd(-suma(aFavor, x => x.current_debt)) + '; NETO por cobrar ' + usd(suma(deud, x => x.current_debt) + suma(aFavor, x => x.current_debt)) : ''));
    if (habla(/\bfavor\b/)) lista(aFavor.reverse(), 40, x => limpio(x.client_name) + ' a favor ' + usd(-x.current_debt));
    lista(deud, habla(/\b(deb|deud|cobrar)/) ? 40 : 8, x => limpio(x.client_name) + ' ' + usd(x.current_debt));
    }
    if (g('abonos').length) L.push('Abonos de clientes en esos días: ' + g('abonos').length + ' por ' + usd(suma(g('abonos'), x => x.amount)));
    if (g('compras').length) L.push('Compras a proveedores: ' + usd(suma(g('compras'), x => x.cost_usd)) + ' (' + Object.entries(agrupar(g('compras'), x => x.supplier_name)).map(([k, x]) => limpio(k) + ' ' + usd(suma(x, y => y.cost_usd))).join('; ') + ')');
    if (g('proveedores').length) L.push('Saldo con proveedores tal como está anotado: ' + g('proveedores').map(x => limpio(x.name) + ' ' + usd(x.current_debt_usd)).join('; '));
    const conSaldo = g('cuentas').filter(c => Math.abs(Number(c.current_balance)) >= 0.01);
    if (hay('Saldo en cuentas', 'cuentas')){
    L.push('SALDO EN CUENTAS (ahora), por moneda: ' + Object.entries(agrupar(conSaldo, x => x.currency)).map(([k, x]) => cant(suma(x, y => y.current_balance), k)).join('; '));
    if (habla(/\b(cuenta|banco|sald|caja|efectiv|plata|dinero|capital|tenemos|hay|queda|balance|resumen)/)) lista(conSaldo, 60, c => limpio(c.name) + ': ' + cant(c.current_balance, c.currency));
    }
    const act = l => l.filter(x => x.activo !== false);
    if (act(g('fijos')).length) L.push('Gastos fijos del mes: ' + act(g('fijos')).map(x => limpio(x.name) + ' ' + cant(x.monto, x.moneda) + (x.dia ? ' día ' + x.dia : '')).join('; '));
    if (act(g('prestamos')).length) L.push('Préstamos y tarjetas: ' + act(g('prestamos')).map(x => limpio(x.name) + ' cuota ' + cant(x.cuota, x.moneda) + ' día ' + x.dia_pago + ', saldo inicial anotado ' + cant(x.saldo_inicial, x.moneda) + ' el ' + x.fecha_inicio).join('; '));
  }
}

// ---------- como trabaja la empresa ----------
const EMPRESA = __EMPRESA__;
const PROTOCOLOS = __PROTOCOLOS__;
L.push('', '## LA EMPRESA', EMPRESA, '', '## HORARIO', p.horarioTxt);
const NO_CUENTAN = ' cambios como cuando cuanto cuantos donde quien quienes para pero este esta estos hacer hace hacen tiene tienen sobre desde hasta entre cual cuales todo todos toda todas favor dime dame hola puede pueden mayor detal cliente clientes hoy ayer dolares monto datos grupo ';
const claves = [...new Set(t.trim().split(' ').filter(w => (w.length >= 4 || /^(?:rst|rct|jep)$/.test(w)) && NO_CUENTAN.indexOf(' ' + w + ' ') === -1).map(w => w.length > 6 ? w.slice(0, 6) : w))];
const elegidas = PROTOCOLOS.map(s => { const x = sinT(s), cab = sinT(s.split('\n')[0]); return { s, n: claves.reduce((a, w) => a + (cab.indexOf(w) !== -1 ? 3 : (x.indexOf(w) !== -1 ? 1 : 0)), 0) }; })
  .filter(x => x.n > 0).sort((a, b) => b.n - a.n).slice(0, 3);
let libre = 10000;
if (elegidas.length) L.push('', '## REGLAS DE TRABAJO QUE PUEDEN SERVIR');
for (const e of elegidas){ if (libre < 500) break; const s = e.s.slice(0, libre); libre -= s.length; L.push(s, ''); }

return [{ json: { datos: L.join('\n').slice(0, 60000), pregunta: p.texto, citado: limpio(p.citado).slice(0, 90) ? String(p.citado).slice(0, 600) : '', charla: p.charla || '' } }];
