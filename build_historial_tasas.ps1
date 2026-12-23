# ============================================================================
#  WORKFLOW "Historial de tasas"  (Cambios JK)
# ============================================================================
#  Pedido de Kelvin (23/12): guardar las tasas que vendio cada dia, para poder preguntarlas despues ("a que tasa vendi el 12").
#
#    Cada 2 Horas (7 am a 11 pm) -> Leer Hoja -> Leer Historial -> Que Cambio -> Guardar en Historial
#
#  - De 7 am a 9 pm guarda SOLO lo que cambio (tambien lo cambiado a mano en la hoja). A las 11 pm, ya cerrados, guarda la foto de
#    TODAS las tasas del dia, aunque no hayan cambiado.
#  - La logica vive SOLO en historial_tasas.js (la copia tambien build_avisos_cuentas.ps1, para contestar). Prueba: test_historial_tasas.mjs.
#  - Las tasas salen del lector de la hoja y del motor de la app (src/constants.js y src/motor.js), copiados al construir.
#  - Escribe en public.historial_tasas (sql\historial_tasas.sql y sql\historial_tasas_recibo.sql). Nunca borra ni cambia filas.
#  - Si la hoja o Supabase no contestan, la vuelta falla y no guarda nada: la siguiente vuelta lo recupera.
#
#  Genera workflow_historial_tasas.json. Se sube con scripts\desplegar_historial_tasas.ps1.
#  Se crea INACTIVO: Kelvin lo activa a mano en n8n.
# ============================================================================
$ErrorActionPreference = 'Stop'

$supaCred = @{ supabaseApi = @{ id = 'JCvvp9JkZ15OpA9E'; name = 'Supabase Cambios JK' } }
$HOJA = 'https://docs.google.com/spreadsheets/d/e/2PACX-1vRwirpun5iWeuc7fc0mvv-nXQl-2ZyJMkOOJbNGLoh9U5qb5Hy9SRKnldeifWHp8a10MC1UK_0DU8co/pub?'

function Leer-Texto($rel){
  $p = Join-Path $PSScriptRoot $rel
  if(-not (Test-Path $p)){ throw "No encontre $rel" }
  $t = [System.IO.File]::ReadAllText($p, [System.Text.Encoding]::UTF8)
  if($t.Length -gt 0 -and [int][char]$t[0] -eq 0xFEFF){ $t = $t.Substring(1) }
  return ($t -replace "`r`n", "`n")
}
function Sacar-Bloque($texto, $inicio, $fin, $que, [switch]$sinFin){
  $i = $texto.IndexOf($inicio)
  if($i -lt 0){ throw "No encontre el comienzo de $que ($inicio)" }
  $j = $texto.IndexOf($fin, $i + $inicio.Length)
  if($j -lt 0){ throw "No encontre el final de $que" }
  if($sinFin){ return $texto.Substring($i, $j - $i) }
  return $texto.Substring($i, $j + $fin.Length - $i)
}

# --- de la app (src/constants.js): la hoja de tasas tal como la lee la app ---
$cst = Leer-Texto 'src\constants.js'
$appHojaJs = @(
  (Sacar-Bloque $cst 'export const PAISES_INICIALES = [' "`n]`n" 'PAISES_INICIALES'),
  (Sacar-Bloque $cst 'export function formatearMonto(' "`n}`n" 'formatearMonto'),
  (Sacar-Bloque $cst 'export async function sincronizarGoogleSheets()' "`n}`n" 'sincronizarGoogleSheets'),
  (Sacar-Bloque $cst 'export function cargarPaises()' "`n}`n" 'cargarPaises')
) -join "`n"
$appHojaJs = $appHojaJs -replace '(?m)^export\s+', ''
# en n8n no hay navegador: la hoja ya la bajo "Leer Hoja" y la memoria es un objeto (se cambian solo esos 2 nombres)
$nFetch = ([regex]::Matches($appHojaJs, 'await fetch\(')).Count
$nLs = ([regex]::Matches($appHojaJs, 'localStorage\.')).Count
if($nFetch -ne 1 -or $nLs -lt 2){ throw "La app cambio como baja la hoja (fetch=$nFetch, localStorage=$nLs): revisa build_historial_tasas.ps1" }
$appHojaJs = $appHojaJs.Replace('await fetch(', 'await fetchHoja(').Replace('localStorage.', 'almacenHoja.')

# --- el motor (src/motor.js, el MISMO de la app) ---
$motorJs = Leer-Texto 'src\motor.js'
$motorJs = $motorJs -replace '(?m)^export\s+function\s+', 'function '
if($motorJs -match '(?m)^\s*(export|import)\s'){ throw 'src/motor.js tiene import/export que no supe quitar.' }

$queCambioCode = @'
// Compara la hoja con lo ultimo guardado y saca las filas nuevas (historial_tasas.js).
const CSV_DE_LA_HOJA = String(($('Leer Hoja').first().json || {}).data || '');
const almacenHoja = (() => { const m = {}; return { getItem: k => (Object.prototype.hasOwnProperty.call(m, k) ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, removeItem: k => { delete m[k]; } }; })();
const fetchHoja = async () => ({ ok: true, text: async () => CSV_DE_LA_HOJA });
// ---------- de la app (src/constants.js), tal cual ----------
__APP_HOJA__
// ---------- el motor (src/motor.js), tal cual ----------
__MOTOR_JK__
__HISTORIAL_TASAS__
// Una pagina de error de Google no es la hoja: sin Ecuador o sin tasas no se guarda nada.
if (!/^[^\n]*tasa\s*env/i.test(CSV_DE_LA_HOJA) || !(await sincronizarGoogleSheets())) throw new Error('No se pudo leer la hoja de tasas');
const filas = filasDeHojaHT(cargarPaises(), { esEcuador, calcularConversion, tieneTasaVIP, tieneTasaMayorRST, tieneTasaMayorVolumen });
if (!filas.length) throw new Error('La hoja de tasas no trae ninguna tasa');
const ahora = Date.now(), horaEc = new Date(ahora - 5 * 3600000).getUTCHours();
return cambiosHT(filas, $('Leer Historial').all().map(i => i.json), horaEc >= 22, ahora).map(json => ({ json }));
'@
$queCambioCode = $queCambioCode.Replace('__APP_HOJA__', $appHojaJs).Replace('__MOTOR_JK__', $motorJs).Replace('__HISTORIAL_TASAS__', (Leer-Texto 'historial_tasas.js').TrimEnd())
if($queCambioCode -match '__(APP_HOJA|MOTOR_JK|HISTORIAL_TASAS)__'){ throw 'Quedo un marcador sin reemplazar en Que Cambio.' }

$nota = @'
## Historial de tasas

Cada 2 horas, de 7 am a 9 pm, mira la hoja de tasas y guarda en Supabase **solo lo que cambió**, también lo que se cambió a mano. A las 11 pm guarda **todas las tasas del día**.

En el grupo de órdenes se le pregunta al bot: **a qué tasa vendí el 12 de diciembre**, **tasa de Colombia ayer**.

**Antes de activar:** correr una vez en Supabase el archivo sql/historial_tasas_recibo.sql.

Credencial: Supabase Cambios JK. No le escribe a nadie.

**Se arma con** build_historial_tasas.ps1 (no editar a mano: el próximo despliegue lo pisa).
'@

$nodes = @(
  [ordered]@{
    parameters = @{ content = $nota; height = 380; width = 560; color = 4 }
    id = 'c8d9e0f1-0000-4a00-8a00-histasas0000'; name = 'Nota'; type = 'n8n-nodes-base.stickyNote'; typeVersion = 1; position = @(-40,-160)
  },
  [ordered]@{
    parameters = @{ rule = @{ interval = @( @{ field = 'cronExpression'; expression = '0 0 7-23/2 * * *' } ) } }
    id = 'c8d9e0f1-0001-4a00-8a00-histasas0001'; name = 'Cada 2 Horas'; type = 'n8n-nodes-base.scheduleTrigger'; typeVersion = 1.1; position = @(0,300)
  },
  [ordered]@{
    parameters = @{ url = ('={{ "' + $HOJA + 'output=csv&nocache=" + $now.toMillis() }}'); options = @{ timeout = 15000 } }
    id = 'c8d9e0f1-0002-4a00-8a00-histasas0002'; name = 'Leer Hoja'; type = 'n8n-nodes-base.httpRequest'; typeVersion = 4; position = @(240,300)
    retryOnFail = $true; maxTries = 4; waitBetweenTries = 5000
  },
  [ordered]@{
    # Lo guardado en los ultimos 10 dias (la foto de cada noche trae todo). Si falla se corta aqui: sin esto no se sabe que cambio.
    parameters = @{ resource = 'row'; operation = 'getAll'; tableId = 'historial_tasas'; returnAll = $true; filterType = 'string'
                    filterString = '={{ "dia=gte." + new Date(Date.now() - 10 * 86400000).toISOString().slice(0, 10) + "&order=id.asc" }}' }
    id = 'c8d9e0f1-0003-4a00-8a00-histasas0003'; name = 'Leer Historial'; type = 'n8n-nodes-base.supabase'; typeVersion = 1; position = @(480,300)
    executeOnce = $true; alwaysOutputData = $true; retryOnFail = $true; maxTries = 3; waitBetweenTries = 3000; credentials = $supaCred
  },
  [ordered]@{
    parameters = @{ jsCode = $queCambioCode }
    id = 'c8d9e0f1-0004-4a00-8a00-histasas0004'; name = 'Que Cambio'; type = 'n8n-nodes-base.code'; typeVersion = 2; position = @(720,300)
  },
  [ordered]@{
    parameters = @{ resource = 'row'; operation = 'create'; tableId = 'historial_tasas'; dataToSend = 'autoMapInputData'; inputsToIgnore = '' }
    id = 'c8d9e0f1-0005-4a00-8a00-histasas0005'; name = 'Guardar en Historial'; type = 'n8n-nodes-base.supabase'; typeVersion = 1; position = @(960,300)
    credentials = $supaCred
  }
)

$sigue = { param($n) @{ main = @( ,@( @{ node = $n; type = 'main'; index = 0 } ) ) } }
$connections = [ordered]@{
  'Cada 2 Horas'   = & $sigue 'Leer Hoja'
  'Leer Hoja'      = & $sigue 'Leer Historial'
  'Leer Historial' = & $sigue 'Que Cambio'
  'Que Cambio'     = & $sigue 'Guardar en Historial'
}

$wf = [ordered]@{
  name = 'Historial de tasas'
  nodes = $nodes
  connections = $connections
  settings = [ordered]@{ executionOrder = 'v1'; timezone = 'America/Guayaquil' }
}
$salida = Join-Path $PSScriptRoot 'workflow_historial_tasas.json'
$json = $wf | ConvertTo-Json -Depth 40
[System.IO.File]::WriteAllText($salida, $json, (New-Object System.Text.UTF8Encoding($false)))
Write-Host ('JSON generado: ' + $salida + ' | nodos: ' + $nodes.Count)
