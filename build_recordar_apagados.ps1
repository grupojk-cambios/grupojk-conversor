# ============================================================================
#  WORKFLOW "Recordar países apagados"  (Cambios JK)
# ============================================================================
#  Pedido de Kelvin (23/12): lo que se apaga en el grupo de ordenes ("no hay Argentina") queda en la hoja (columna "País activo")
#  y ya no vuelve solo al otro dia. Este aviso, 5 minutos despues de abrir, dice en ese mismo grupo que sigue apagado.
#
#    Cada Mañana -> Toca Abrir? (horario_jk.js) -> Leer Hoja -> Armar Recordatorio (si no hay nada apagado, se calla) -> Avisar en Ordenes
#
#  SOLO LEE la hoja. Como lee la columna: estadoActivo (src/motor.js), el mismo de la app y los bots.
#  Genera workflow_recordar_apagados.json. Se sube con scripts\desplegar_recordar_apagados.ps1.
#  Se crea INACTIVO: Kelvin lo activa a mano en n8n. Prueba: test_pais_activo_hoja.mjs.
# ============================================================================
$ErrorActionPreference = 'Stop'

$GRUPO_ORDENES = '120363415347753453@g.us'       # "Ordenes Para el BOT de Cambios JK" (igual que build_v12.ps1)
$HOJA = 'https://docs.google.com/spreadsheets/d/e/2PACX-1vRwirpun5iWeuc7fc0mvv-nXQl-2ZyJMkOOJbNGLoh9U5qb5Hy9SRKnldeifWHp8a10MC1UK_0DU8co/pub?gid=0&single=true&output=csv'
$evoCred = @{ httpHeaderAuth = @{ id = '70cMtifwmTdIqY1l'; name = 'Evolution apikey Kelvin 0380' } }

. (Join-Path $PSScriptRoot 'horario_jk.ps1')
function Leer-Js($rel){ return [System.IO.File]::ReadAllText((Join-Path $PSScriptRoot $rel), [System.Text.Encoding]::UTF8).Replace("`r`n", "`n").TrimEnd() }
$motorJs = (Leer-Js 'src/motor.js') -replace '(?m)^export\s+function\s+', 'function '
if($motorJs -match '(?m)^\s*(export|import)\s'){ throw 'src/motor.js tiene import/export que no supe quitar.' }

$armarCode = $motorJs + "`n" + (Leer-Js 'disponibilidad_jk.js') + "`n" + @'
// ----- el recordatorio -----
const hojaR = filasPaisActivoJK(String(($input.first().json || {}).data || '')).filas;
const quienes = a => hojaR.filter(f => f.activo === a).map(f => f.nombre).filter((x, i, l) => l.indexOf(x) === i).join(', ');
const no = quienes('no'), envio = quienes('envio'), recibo = quienes('recibo');
if (!no && !envio && !recibo) return [];
return [{ json: { texto: '☀️ Buenos días. Así siguen en la hoja (País activo):'
  + (no ? '\n\n🔴 *Apagados:* ' + no : '') + (envio ? '\n\n🔵 *Solo envío:* ' + envio : '') + (recibo ? '\n\n🟣 *Solo recibir:* ' + recibo : '')
  + '\n\nPara encender uno, escribe aquí *si hay* y el país. Ej.: *si hay Argentina*.' } }];
'@.Replace("`r`n", "`n")

$nota = @'
## Recordar países apagados

**Para qué sirve:** 5 minutos después de abrir (el horario sale de horario_jk.js; un día cerrado no corre) dice en el grupo de órdenes qué países siguen en **No**, **Solo Envio** o **Solo Recibo** en la columna "País activo" de la hoja de tasas. Si todos están en Si, no escribe nada.

**No cambia nada:** solo lee la hoja.

**Necesita:** Evolution apikey Kelvin 0380.

**Se arma con** build_recordar_apagados.ps1 (no editar a mano: el próximo despliegue lo pisa).
'@

$nodes = @(
  [ordered]@{
    parameters = @{ content = $nota; height = 320; width = 520; color = 4 }
    id = 'd4e5f6a7-0000-4a00-8a00-apagados0000'; name = 'Nota'; type = 'n8n-nodes-base.stickyNote'; typeVersion = 1; position = @(-40,-80)
  },
  [ordered]@{
    parameters = @{ rule = @{ interval = @( ,@{ field = 'cronExpression'; expression = $cronAlAbrir } ) } }
    id = 'd4e5f6a7-0001-4a00-8a00-apagados0001'; name = 'Cada Mañana'; type = 'n8n-nodes-base.scheduleTrigger'; typeVersion = 1.1; position = @(0,300)
  },
  [ordered]@{
    parameters = @{ jsCode = $tocaAbrirJs }
    id = 'd4e5f6a7-0002-4a00-8a00-apagados0002'; name = 'Toca Abrir?'; type = 'n8n-nodes-base.code'; typeVersion = 2; position = @(220,300)
  },
  [ordered]@{
    parameters = @{ url = $HOJA; options = @{ timeout = 10000 } }
    id = 'd4e5f6a7-0003-4a00-8a00-apagados0003'; name = 'Leer Hoja'; type = 'n8n-nodes-base.httpRequest'; typeVersion = 4; position = @(440,300)
    retryOnFail = $true; maxTries = 3; waitBetweenTries = 3000
  },
  [ordered]@{
    parameters = @{ jsCode = $armarCode }
    id = 'd4e5f6a7-0004-4a00-8a00-apagados0004'; name = 'Armar Recordatorio'; type = 'n8n-nodes-base.code'; typeVersion = 2; position = @(660,300)
  },
  [ordered]@{
    parameters = [ordered]@{ method = 'POST'; url = 'http://evolution-api:8080/message/sendText/BOT%20JK%20Kelvin'
                             authentication = 'genericCredentialType'; genericAuthType = 'httpHeaderAuth'; sendHeaders = $true
                             headerParameters = @{ parameters = @( ,@{ name = 'Content-Type'; value = 'application/json' } ) }; sendBody = $true; specifyBody = 'json'
                             jsonBody = '={{ JSON.stringify({ number: "' + $GRUPO_ORDENES + '", text: $json.texto }) }}'; options = @{ timeout = 60000 } }
    id = 'd4e5f6a7-0005-4a00-8a00-apagados0005'; name = 'Avisar en Ordenes'; type = 'n8n-nodes-base.httpRequest'; typeVersion = 4; position = @(880,300)
    credentials = $evoCred
  }
)
$sigue = { param($n) @{ main = @( ,@( @{ node = $n; type = 'main'; index = 0 } ) ) } }
$connections = [ordered]@{
  'Cada Mañana'        = & $sigue 'Toca Abrir?'
  'Toca Abrir?'        = & $sigue 'Leer Hoja'
  'Leer Hoja'          = & $sigue 'Armar Recordatorio'
  'Armar Recordatorio' = & $sigue 'Avisar en Ordenes'
}
$wf = [ordered]@{
  name = 'Recordar países apagados'
  nodes = $nodes
  connections = $connections
  settings = [ordered]@{ executionOrder = 'v1'; timezone = 'America/Guayaquil' }
}
$salida = Join-Path $PSScriptRoot 'workflow_recordar_apagados.json'
[System.IO.File]::WriteAllText($salida, ($wf | ConvertTo-Json -Depth 40), (New-Object System.Text.UTF8Encoding($false)))
Write-Host ('JSON generado: ' + $salida + ' | nodos: ' + $nodes.Count)
