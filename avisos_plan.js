// ===== QUE SE LEE DE SUPABASE (solo lectura) =====
// Una consulta por item. La primera columna de cada una va renombrada "k_<clave>": asi "Armar Resumen" sabe de que tabla es cada
// fila. BASE = 'bot' (Supabase del bot) o 'contabilidad' (el sistema contable). NUNCA se piden cedulas, claves, telefonos ni cuentas.
const p = $('Entender Pedido').first().json;
const r = p.rango;
const masD = (iso, n) => new Date(Date.parse(iso + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);
const desde = r.desde, hasta = r.hasta;
const ts = c => c + '=gte.' + desde + 'T05:00:00Z&' + c + '=lt.' + masD(hasta, 1) + 'T05:00:00Z';     // dia de Ecuador
const dia = c => c + '=gte.' + desde + '&' + c + '=lte.' + hasta;
const q = (clave, tabla, id, columnas, filtro) => ({ json: { clave, tabla, filtro: 'select=k_' + clave + ':' + id + (columnas ? ',' + columnas : '') + (filtro ? '&' + filtro : '') } });
const conNombre = Boolean(p.nombres && p.nombres.length), hace30 = masD(p.hoy, -30);
const suyo = col => p.nombres.map(n => '&' + col + '=ilike.*' + n.replace(/[aeioun]/g, '_') + '*').join('');      // "_" = cualquier letra: con o sin tilde
const plan = [];
if (BASE === 'bot'){
  plan.push(
    q('grupos', 'grupos_mayor', 'grupo_jid', 'nombre,tipo,activo,publicar,forma_pago,permite_fiado,limite_fiado_usd', 'order=nombre.asc'),
    q('saldos', 'saldo_mayor', 'grupo_jid', 'saldo_corrido', 'order=saldo_corrido.asc'),
    q('diario', 'saldo_mayor_diario', 'grupo_jid', 'cliente_nombre,dia,pagado,pedido,ajustes', dia('dia') + '&order=dia.asc'),
    q('opmayor', 'transacciones_mayor_por_whatsapp', 'id', 'creado,cliente_nombre,tipo,pais,banco,monto_usd,estado', ts('creado') + '&tipo=in.(beneficiario,rst,rct,mixto)&order=id.asc'),
    q('opdetal', 'transacciones_detal_por_whatsapp', 'id', 'creado,nombre_cliente,estado,monto_deposito,banco_origen,publicado_en,enviada_en', ts('creado') + '&order=id.asc'),
    q('rst', 'vigilancia_rst_mayor', 'id', 'banco,resumen,recibido_en,vence_en,cobro,cobrado_por_nombre,origen', ts('recibido_en') + '&order=id.asc'),
    q('rstpend', 'vigilancia_rst_mayor', 'id', 'banco,resumen,recibido_en,vence_en,cobro,origen', 'cobro=eq.pendiente&recibido_en=gte.' + masD(p.hoy, -7) + 'T05:00:00Z&order=vence_en.asc'),
    q('cobradores', 'caja_cobradores', 'cobrador', 'cobrador_nombre,rst_cobrados,cobrado,entregado,debe_entregar,ultimo_corte', 'order=debe_entregar.desc'),
    q('cortes', 'cortes_cobradores', 'id', 'hasta,cobrador_nombre,n_rst,total_usd', ts('hasta') + '&order=hasta.asc'),
    q('entregas', 'entregas_cobradores', 'id', 'fecha,cobrador_nombre,monto_usd,nota', ts('fecha') + '&order=fecha.asc'),
    q('tasas', 'historial_tasas', 'id', 'creado,pais,tasa_detal,tasa_mayor_cuenta,tasa_mayor_rst,tasa_mayor_1000', 'creado=gte.' + masD(hasta, -14) + 'T05:00:00Z&creado=lt.' + masD(hasta, 1) + 'T05:00:00Z&order=id.asc'),
    q('clientesdetal', 'clientes_bot_detal', 'whatsapp', '', ''));
  // Si nombra a alguien, lo suyo de los ultimos 30 dias (el pedido del mayor puede ser de otro cliente: se busca en el texto).
  if (conNombre) plan.push(
    q('busca', 'transacciones_mayor_por_whatsapp', 'id', 'creado,cliente_nombre,tipo,pais,banco,monto_usd,estado', 'creado=gte.' + hace30 + 'T05:00:00Z&tipo=in.(beneficiario,rst,rct,mixto)' + suyo('texto') + '&order=id.desc'),
    q('buscadetal', 'transacciones_detal_por_whatsapp', 'id', 'creado,nombre_cliente,estado,monto_deposito', 'creado=gte.' + hace30 + 'T05:00:00Z' + suyo('nombre_cliente') + '&order=id.desc'),
    q('buscarst', 'vigilancia_rst_mayor', 'id', 'resumen,recibido_en,cobro,cobrado_por_nombre', 'recibido_en=gte.' + hace30 + 'T05:00:00Z' + suyo('resumen') + '&order=id.desc'));
} else for (const m of ['mayor', 'detal']){ plan.push(
  q(m + '_cuentas', m + '_cuentas', 'id', 'name,currency,current_balance,type', 'order=order_index.asc'),
  q(m + '_deudores', m + '_deudores', 'id', 'client_name,current_debt', 'current_debt=neq.0&order=current_debt.desc'),
  q(m + '_proveedores', m + '_proveedores', 'id', 'name,current_debt_usd', 'current_debt_usd=neq.0'),
  q(m + '_ventas', m + '_ventas_regionales', 'id', 'date,client_name,currency,amount_ves,total_to_pay,net_profit', dia('date') + '&order=date.asc'),
  q(m + '_cripto', m + '_ventas_cripto_dolar', 'id', 'date,client_name,operation_type,usdt_amount,total_to_pay,net_profit', dia('date')),
  q(m + '_movimientos', m + '_gastos_ingresos', 'id', 'date,type,category,description,amount,account_id,notes', dia('date') + '&order=date.asc'),
  q(m + '_reportes', m + '_reportes_diarios', 'id', 'date,cuadra,ganancia_neta,operadora,ganancia:data->ganancia', 'date=lte.' + hasta + '&date=gte.' + masD(desde, -10) + '&order=date.asc'),
  q(m + '_cierres', m + '_cierres_diarios', 'id', 'date,net_profit_day,total_debtors_usd', 'date=lte.' + hasta + '&date=gte.' + masD(desde, -10) + '&order=date.asc'),
  q(m + '_nomina', m + '_pagos_nomina', 'id', 'date,employee_name,period,amount_usd', dia('date') + '&order=date.asc'),
  q(m + '_empleados', m + '_empleados', 'id', 'name,position,base_salary,salary_currency,payment_frequency', 'is_active=eq.true'),
  q(m + '_servicios', m + '_gastos_servicios', 'id', 'date,category,description,amount_usd', dia('date') + '&order=date.asc'),
  q(m + '_fijos', m + '_gastos_fijos', 'id', 'name,monto:data->amount,moneda:data->>currency,dia:data->day_of_month,activo:data->is_active', ''),
  q(m + '_prestamos', m + '_prestamos', 'id', 'name,cuota:data->cuota,moneda:data->>currency,dia_pago:data->dia_pago,saldo_inicial:data->saldo_inicial,fecha_inicio:data->>fecha_inicio,activo:data->is_active', ''),
  q(m + '_abonos', m + '_abonos_deudores', 'id', 'date,client_name,amount', dia('date') + '&order=date.asc'),
  q(m + '_compras', m + '_compras_proveedores', 'id', 'date,supplier_name,currency,quantity,cost_usd', dia('date') + '&order=date.asc'));
  if (conNombre) plan.push(
    q(m + '_buscaventas', m + '_ventas_regionales', 'id', 'date,client_name,currency,amount_ves,total_to_pay,net_profit', 'date=gte.' + hace30 + suyo('client_name') + '&order=date.desc'),
    q(m + '_buscaabonos', m + '_abonos_deudores', 'id', 'date,client_name,amount', 'date=gte.' + hace30 + suyo('client_name') + '&order=date.desc'));
}
// Una pregunta de un solo tema lee solo lo suyo (contesta en segundos). Siempre queda al menos una: sin items, n8n corta el camino.
const suyas = p.claves ? plan.filter(x => p.claves.includes(x.json.clave)) : plan;
return suyas.length ? suyas : plan.slice(0, 1);
