# ============================================================================
#  WORKFLOW "Mayor: cobro fiados del dia"  (Cambios JK)
# ============================================================================
#  Revisa dos veces al dia (5:00 pm y 7:30 pm hora Ecuador) la vista
#  public.fiados_pendientes_hoy en Supabase: los grupos de clientes con
#  permite_fiado = true que aun tienen saldo pendiente hoy.
#
#    1. Horario Cobro Fiados -> 2. Leer Fiados Pendientes
#      -> 3. Armar Recordatorios -> 4. Enviar Aviso
#
#  - Modo ($COBRO_FIADOS_MODO):
#    'ensayo' = manda un unico resumen consolidado al grupo de avisos
#               ("Notificaciones Clientes"), sin escribir a ningun cliente.
#    'real'   = manda recordatorio cordial a cada grupo con publicar = true
#               y ademas el resumen consolidado a "Notificaciones Clientes".
#
#  Genera workflow_mayor_cobro_fiados.json.
#  Se sube con scripts\desplegar_mayor_cobro_fiados.ps1 (se crea INACTIVO).
# ============================================================================
$ErrorActionPreference = 'Stop'

. (Join-Path $PSScriptRoot 'mayor_comun.ps1')

$COBRO_FIADOS_MODO = 'ensayo'
$supaCred = @{ supabaseApi = @{ id = 'JCvvp9JkZ15OpA9E'; name = 'Supabase Cambios JK' } }

$armarCode = @'
// ===== COBRO DE FIADOS (5:00 pm y 7:30 pm) Y SALDOS A FAVOR AL CIERRE (8:00 pm) =====
const MODO = '__MODO_COBRO__';
const GRUPO_AVISOS = '__GRUPO_AVISOS__';
// (Kelvin, 15/12) En avisos solo lo REAL: mientras el cobro de fiados (y el saldo) siga en ensayo, no se manda el resumen.
if (MODO !== 'real' && !__AVISAR_ENSAYOS__) return [];
const fmt2 = v => { const n = Math.round((Number(v) || 0) * 100) / 100; return Number.isInteger(n) ? String(n) : n.toFixed(2); };
const ec = new Date(Date.now() - 5 * 3600000);
const horaEc = ec.getUTCHours();
let h = horaEc; const ap = h >= 12 ? 'pm' : 'am'; h = h % 12 || 12;
const horaTxt = h + ':' + String(ec.getUTCMinutes()).padStart(2, '0') + ' ' + ap;

// ---------- 8:00 PM: AVISO DE SALDOS A FAVOR AL CIERRE (01/12) ----------
if (horaEc >= 20) {
  let saldos = [], grupos = [];
  try { saldos = $('3. Leer Saldos Mayor').all().map(i => i.json).filter(r => r && r.grupo_jid && !r.error); } catch (e) { saldos = []; }
  try { grupos = $('4. Leer Grupos Clientes').all().map(i => i.json).filter(g => g && g.grupo_jid && !g.error); } catch (e) { grupos = []; }
  const porJid = {};
  for (const g of grupos) porJid[g.grupo_jid] = g;
  const out = [];
  const lineas = [];
  let totalFavor = 0;
  for (const s of saldos) {
    const g = porJid[s.grupo_jid];
    if (!g) continue;
    if (g.proveedor === true) continue;      // un PROVEEDOR no lleva saldo (Kelvin, 10/12)
    const favor = Math.round((Number(s.saldo_corrido) || 0) * 100) / 100;
    if (!(favor > 0.5)) continue;
    totalFavor = Math.round((totalFavor + favor) * 100) / 100;
    const nom = String(g.nombre || s.grupo_jid).trim();
    lineas.push('• ' + nom + ': +' + fmt2(favor) + '$');
    if (MODO === 'real' && g.publicar === true) {
      const msgCliente = 'Hola buenas noches. Te informamos que al cierre de hoy tienes un saldo a favor de ' + fmt2(favor) + '$. ¡Gracias!';
      out.push({ json: { jid: g.grupo_jid, texto: msgCliente } });
    }
  }
  if (!lineas.length) return [];
  const enc = (MODO === 'real' ? '💰' : '🧪 ENSAYO — 💰') + ' Saldos a favor al cierre (' + horaTxt + '):';
  const res = [enc, '', ...lineas, '', 'Total a favor: ' + fmt2(totalFavor) + '$ (' + lineas.length + ' grupo' + (lineas.length === 1 ? '' : 's') + ')'].join('\n');
  out.push({ json: { jid: GRUPO_AVISOS, texto: res } });
  return out;
}

// ---------- 5:00 PM y 7:30 PM: COBRO DE DEUDAS (solo si saldo_corrido < -0.50$) ----------
let filas = [];
try {
  filas = $('2. Leer Fiados Pendientes').all().map(i => i.json).filter(r => r && r.grupo_jid && !r.error);
} catch (e) { filas = []; }
if (!filas.length) return [];
// Los PROVEEDORES (grupos_mayor.proveedor = true) no llevan saldo: ni se les cobra ni salen en la lista (Kelvin, 10/12).
const proveedores = new Set();
try { for (const it of $('4. Leer Grupos Clientes').all()){ const g = it.json || {}; if (g.grupo_jid && g.proveedor === true) proveedores.add(g.grupo_jid); } } catch (e) {}
filas = filas.filter(r => !proveedores.has(r.grupo_jid));

const out = [];
let totalDeuda = 0;
const lineasResumen = [];
for (const r of filas) {
  const corrido = Math.round((Number(r.saldo_corrido) || 0) * 100) / 100;
  if (!(corrido < -0.5)) continue;                                      // si tiene saldo a favor o en cero: NO se cobra
  const deudaHoy = Math.round((Number(r.deuda_hoy) || 0) * 100) / 100;
  const montoCobrar = Math.round(-corrido * 100) / 100;                 // manda el saldo corrido (ej. +200 ayer - 100 hoy = +100 favor -> no cobra)
  totalDeuda = Math.round((totalDeuda + montoCobrar) * 100) / 100;
  const nom = String(r.nombre || r.grupo_jid).trim();
  const extraAyer = (deudaHoy > 0.5 && Math.abs(montoCobrar - deudaHoy) > 0.5) ? (' (hoy ' + fmt2(deudaHoy) + '$ · total ' + fmt2(montoCobrar) + '$)') : '';
  const extraTope = (Number(r.limite_fiado_usd) > 0) ? (' · tope ' + fmt2(r.limite_fiado_usd) + '$') : '';
  lineasResumen.push('• ' + nom + ': ' + fmt2(montoCobrar) + '$' + extraAyer + extraTope);

  if (MODO === 'real' && r.publicar === true) {
    const msgCliente = 'Hola buenas tardes. Te recordamos que tienes un saldo pendiente de hoy por ' + fmt2(montoCobrar) + '$. Por favor envíanos el pago antes del cierre para mantener tu línea de crédito activa. ¡Gracias!';
    out.push({ json: { jid: r.grupo_jid, texto: msgCliente } });
  }
}

if (!lineasResumen.length) return [];

const encabezado = (MODO === 'real' ? '💳' : '🧪 ENSAYO — 💳') + ' Fiados pendientes (' + horaTxt + '):';
const resumen = [encabezado, '', ...lineasResumen, '', 'Total por cobrar: ' + fmt2(totalDeuda) + '$ (' + lineasResumen.length + ' grupo' + (lineasResumen.length === 1 ? '' : 's') + ')'].join('\n');
out.push({ json: { jid: GRUPO_AVISOS, texto: resumen } });
return out;
'@
$armarCode = $armarCode.Replace('__MODO_COBRO__', $COBRO_FIADOS_MODO).Replace('__GRUPO_AVISOS__', $GRUPO_AVISOS).Replace('__AVISAR_ENSAYOS__', $(if ($AVISAR_ENSAYOS) { 'true' } else { 'false' }))

$nota = @'
## Mayor: cobro fiados del dia y saldos a favor
Revisa a las **5:00 pm** y **7:30 pm** (hora Ecuador) los grupos con saldo deudor (`saldo_corrido < -0.50$`), y a las **8:00 pm** los grupos con **saldo a favor** (`saldo_corrido > 0.50$`).

- **Modo ENSAYO** (`$COBRO_FIADOS_MODO = 'ensayo'`): envia resumen consolidado al grupo **Notificaciones Clientes** sin escribir a los clientes.
- **Modo REAL** (`'real'`): envia recordatorio cordial (deuda a las 5:00/7:30 pm, saldo a favor a las 8:00 pm) a cada grupo con `publicar = true` y ademas el resumen a **Notificaciones Clientes**.

Se crea **INACTIVO**: activalo en n8n despues de correr `sql/mayor_credito.sql`.
'@

$nodes = @(
  [ordered]@{
    parameters = @{ content = $nota; height = 340; width = 560; color = 5 }
    id = 'f4a5b6c7-0000-4e00-8e00-mayorfiado000'; name = 'Nota'; type = 'n8n-nodes-base.stickyNote'; typeVersion = 1; position = @(0,-120)
  },
  [ordered]@{
    parameters = @{ rule = @{ interval = @(
      @{ field = 'cronExpression'; expression = '0 0 17 * * *' },
      @{ field = 'cronExpression'; expression = '0 30 19 * * *' },
      @{ field = 'cronExpression'; expression = '0 0 20 * * *' }
    ) } }
    id = 'f4a5b6c7-0001-4e00-8e00-mayorfiado001'; name = '1. Horario Cobro Fiados'; type = 'n8n-nodes-base.scheduleTrigger'; typeVersion = 1.1; position = @(0,300)
  },
  [ordered]@{
    parameters = @{ resource = 'row'; operation = 'getAll'; tableId = 'fiados_pendientes_hoy'; returnAll = $true }
    id = 'f4a5b6c7-0002-4e00-8e00-mayorfiado002'; name = '2. Leer Fiados Pendientes'; type = 'n8n-nodes-base.supabase'; typeVersion = 1; position = @(240,300)
    onError = 'continueRegularOutput'; alwaysOutputData = $true; credentials = $supaCred
  },
  [ordered]@{
    parameters = @{ resource = 'row'; operation = 'getAll'; tableId = 'saldo_mayor'; returnAll = $true }
    id = 'f4a5b6c7-0005-4e00-8e00-mayorfiado005'; name = '3. Leer Saldos Mayor'; type = 'n8n-nodes-base.supabase'; typeVersion = 1; position = @(480,300)
    executeOnce = $true; onError = 'continueRegularOutput'; alwaysOutputData = $true; credentials = $supaCred
  },
  [ordered]@{
    parameters = @{ resource = 'row'; operation = 'getAll'; tableId = 'grupos_mayor'; returnAll = $true; filterType = 'string'; filterString = 'tipo=eq.cliente&activo=eq.true' }
    id = 'f4a5b6c7-0006-4e00-8e00-mayorfiado006'; name = '4. Leer Grupos Clientes'; type = 'n8n-nodes-base.supabase'; typeVersion = 1; position = @(720,300)
    executeOnce = $true; onError = 'continueRegularOutput'; alwaysOutputData = $true; credentials = $supaCred
  },
  [ordered]@{
    parameters = @{ jsCode = $armarCode }
    id = 'f4a5b6c7-0003-4e00-8e00-mayorfiado003'; name = '5. Armar Recordatorios'; type = 'n8n-nodes-base.code'; typeVersion = 2; position = @(960,300)
  },
  [ordered]@{
    parameters = [ordered]@{ method = 'POST'; url = 'http://evolution-api:8080/message/sendText/BOT%20JK%20Kelvin'
                    authentication = 'genericCredentialType'; genericAuthType = 'httpHeaderAuth'; sendHeaders = $true
                    headerParameters = @{ parameters = @( @{ name = 'Content-Type'; value = 'application/json' } ) }; sendBody = $true; specifyBody = 'json'
                    jsonBody = '={{ JSON.stringify({ number: $json.jid, text: $json.texto }) }}'; options = @{ timeout = 60000 } }
    id = 'f4a5b6c7-0004-4e00-8e00-mayorfiado004'; name = '6. Enviar Aviso'; type = 'n8n-nodes-base.httpRequest'; typeVersion = 4; position = @(1200,300)
    onError = 'continueRegularOutput'; retryOnFail = $false; credentials = $evoHeaderCred
  }
)

$connections = [ordered]@{
  '1. Horario Cobro Fiados'   = @{ main = @( ,@( @{ node='2. Leer Fiados Pendientes'; type='main'; index=0 } ) ) }
  '2. Leer Fiados Pendientes' = @{ main = @( ,@( @{ node='3. Leer Saldos Mayor'; type='main'; index=0 } ) ) }
  '3. Leer Saldos Mayor'      = @{ main = @( ,@( @{ node='4. Leer Grupos Clientes'; type='main'; index=0 } ) ) }
  '4. Leer Grupos Clientes'   = @{ main = @( ,@( @{ node='5. Armar Recordatorios'; type='main'; index=0 } ) ) }
  '5. Armar Recordatorios'    = @{ main = @( ,@( @{ node='6. Enviar Aviso'; type='main'; index=0 } ) ) }
}

$wf = [ordered]@{
  name = 'Mayor: cobro fiados del dia'
  nodes = $nodes
  connections = $connections
  settings = [ordered]@{ executionOrder = 'v1'; timezone = 'America/Guayaquil' }
}
$salida = Join-Path $PSScriptRoot 'workflow_mayor_cobro_fiados.json'
$json = $wf | ConvertTo-Json -Depth 40
[System.IO.File]::WriteAllText($salida, $json, (New-Object System.Text.UTF8Encoding($false)))
Write-Host ('JSON generado: ' + $salida + ' | nodos: ' + $nodes.Count)
