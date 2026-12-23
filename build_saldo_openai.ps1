# ============================================================================
#  WORKFLOW "Alarma de saldo de OpenAI"  (Cambios JK)
# ============================================================================
#  Pedido de Kelvin (22/12): una ALARMA cuando queden $1 en OpenAI. Ese dia el saldo se acabó a las 4:02 pm y el bot
#  dejó de contestarles a los clientes sin que nadie se enterara.
#
#    Cada 30 Minutos ----------------------------------------> Leer Estado -> Probar OpenAI -> Leer Gasto -> Decidir
#    Anotar Saldo (formulario) -> Preparar Saldo -> Guardar Saldo Nuevo -^        -> Guardar Estado -> Hay Aviso? -> Avisar por Telegram
#
#  - La logica (cuanto queda y cuando se avisa) vive SOLO en saldo_openai.js. Prueba: test_saldo_openai.mjs.
#  - Avisa por TELEGRAM y no por WhatsApp: el bot usa el mismo numero de Kelvin, y lo que sale de su numero no le suena.
#  - "Leer Gasto" necesita una credencial Header Auth con la Admin key de OpenAI (la llave normal del bot no puede leer lo gastado).
#    Kelvin la crea y la elige a mano en n8n; NO va en este archivo. El despliegue conserva la que este puesta.
#
#  Genera workflow_saldo_openai.json. Se sube con scripts\desplegar_saldo_openai.ps1.
#  Se crea INACTIVO: Kelvin lo activa a mano en n8n.
# ============================================================================
$ErrorActionPreference = 'Stop'

$CHAT_KELVIN = '627887509'                       # el mismo chat de Telegram de las fallas de apertura y cierre
$CLAVE = 'saldoOpenAI'
$RUTA_FORM = 'saldo-openai'
$LINK_FORM = 'https://cambios-jk-remesas-n8n.wh5rmr.easypanel.host/form/' + $RUTA_FORM

$redisCred  = @{ redis = @{ id = 'SKkvpS5A65SOcmJs'; name = 'Redis memoria para Cambios JK' } }
$openAiCred = @{ openAiApi = @{ id = '44lRGIyEnSk1lMc5'; name = 'cambios jk para n8n' } }
$tgCred     = @{ telegramApi = @{ id = 'qb4kRPKHUMWXYXLl'; name = 'Telegram Tasas Proveedores' } }

$utf8 = New-Object System.Text.UTF8Encoding($false)
$logica = [System.IO.File]::ReadAllText((Join-Path $PSScriptRoot 'saldo_openai.js'), $utf8).Replace("`r`n", "`n").TrimEnd()

$prepararCode = @'
// El saldo que Kelvin vio en la pagina de OpenAI. Lo gastado hasta ahora se lee en la misma vuelta.
const j = $input.first().json || {};
const saldo = Number(String(j['Saldo que ves en OpenAI (USD)'] ?? '').replace(',', '.'));
if (!isFinite(saldo) || saldo < 0) throw new Error('El saldo no es un numero');
return [{ json: { estado: JSON.stringify({ saldo, desde: Date.now(), nuevo: true }) } }];
'@

$decidirCode = $logica + "`n`n" + @'
let estado = {};
try { estado = JSON.parse($('Leer Estado').first().json.estado || '{}') || {}; } catch(e){ estado = {}; }
const r = decidir(estado, $('Leer Gasto').first().json, $('Probar OpenAI').first().json, Date.now(), '__LINK_FORM__');
return [{ json: { estado: JSON.stringify(r.estado), texto: r.texto } }];
'@.Replace('__LINK_FORM__', $LINK_FORM)

$nota = @"
## Alarma de saldo de OpenAI

Cada 30 minutos calcula cuánto queda en OpenAI y, cuando queda **1 dólar o menos**, manda una alarma por **Telegram**. La repite cada 2 horas (cada hora si ya se acabó), de 7 am a 10 pm, hasta que recargues.

**Cada vez que recargues**, anota el saldo nuevo en: $LINK_FORM

**Antes de activar:** en el nodo *Leer Gasto* elige la credencial con la **Admin key** de OpenAI (tipo Header Auth, Name: Authorization, Value: Bearer y la llave).

Credenciales: Redis, OpenAI, Telegram y la Admin key.
"@

$completa = @{ timeout = 30000; response = @{ response = @{ fullResponse = $true; neverError = $true; responseFormat = 'json' } } }

$nodes = @(
  [ordered]@{
    parameters = @{ content = $nota; height = 380; width = 560; color = 3 }
    id = 'a7b8c9d0-0000-4a00-8a00-saldoopenai0'; name = 'Nota'; type = 'n8n-nodes-base.stickyNote'; typeVersion = 1; position = @(-40,-160)
  },
  [ordered]@{
    parameters = @{ rule = @{ interval = @( @{ field = 'cronExpression'; expression = '0 */30 * * * *' } ) } }
    id = 'a7b8c9d0-0001-4a00-8a00-saldoopenai1'; name = 'Cada 30 Minutos'; type = 'n8n-nodes-base.scheduleTrigger'; typeVersion = 1.1; position = @(352,300)
  },
  [ordered]@{
    parameters = @{ formTitle = 'Saldo de OpenAI'; formDescription = 'Anota el saldo que sale ahora mismo en la página de pagos de OpenAI. Te llega la confirmación por Telegram.'
                    formFields = @{ values = @( @{ fieldLabel = 'Saldo que ves en OpenAI (USD)'; fieldType = 'number'; placeholder = '19.99'; requiredField = $true } ) }
                    responseMode = 'onReceived'
                    options = @{ path = $RUTA_FORM; buttonLabel = 'Anotar'; appendAttribution = $false; ignoreBots = $true
                                 respondWithOptions = @{ values = @{ respondWith = 'text'; formSubmittedText = 'Recibido. Mira la confirmación en Telegram.' } } } }
    id = 'a7b8c9d0-0002-4a00-8a00-saldoopenai2'; name = 'Anotar Saldo'; type = 'n8n-nodes-base.formTrigger'; typeVersion = 2.2; position = @(0,500)
    webhookId = 'a7b8c9d0-0102-4a00-8a00-saldoopenaif'
  },
  [ordered]@{
    parameters = @{ jsCode = $prepararCode }
    id = 'a7b8c9d0-0003-4a00-8a00-saldoopenai3'; name = 'Preparar Saldo'; type = 'n8n-nodes-base.code'; typeVersion = 2; position = @(176,500)
  },
  [ordered]@{
    parameters = @{ operation = 'set'; key = $CLAVE; value = '={{ $json.estado }}'; keyType = 'string' }
    id = 'a7b8c9d0-0004-4a00-8a00-saldoopenai4'; name = 'Guardar Saldo Nuevo'; type = 'n8n-nodes-base.redis'; typeVersion = 1; position = @(352,500)
    credentials = $redisCred
  },
  [ordered]@{
    # Si Redis falla, la vuelta se corta aqui: seguir pisaria el saldo anotado.
    parameters = @{ operation = 'get'; key = $CLAVE; propertyName = 'estado'; keyType = 'string'; options = @{} }
    id = 'a7b8c9d0-0005-4a00-8a00-saldoopenai5'; name = 'Leer Estado'; type = 'n8n-nodes-base.redis'; typeVersion = 1; position = @(528,300)
    alwaysOutputData = $true; credentials = $redisCred
  },
  [ordered]@{
    # La llamada mas barata posible, solo para saber si OpenAI contesta o dice que no hay creditos.
    parameters = @{ method = 'POST'; url = 'https://api.openai.com/v1/chat/completions'; authentication = 'predefinedCredentialType'; nodeCredentialType = 'openAiApi'
                    sendBody = $true; specifyBody = 'json'; jsonBody = '{"model":"gpt-4o-mini","max_tokens":1,"messages":[{"role":"user","content":"ok"}]}'
                    options = $completa }
    id = 'a7b8c9d0-0006-4a00-8a00-saldoopenai6'; name = 'Probar OpenAI'; type = 'n8n-nodes-base.httpRequest'; typeVersion = 4; position = @(704,300)
    onError = 'continueRegularOutput'; alwaysOutputData = $true; credentials = $openAiCred
  },
  [ordered]@{
    # Lo gastado por dia (UTC) desde el dia en que se anoto el saldo. Sin "credentials" a proposito: ver el encabezado.
    parameters = @{ method = 'GET'; url = 'https://api.openai.com/v1/organization/costs'; authentication = 'genericCredentialType'; genericAuthType = 'httpHeaderAuth'
                    sendQuery = $true
                    queryParameters = @{ parameters = @(
                      @{ name = 'start_time'; value = "={{ Math.floor(((() => { try { return JSON.parse(`$('Leer Estado').first().json.estado).desde } catch(e) { return 0 } })() || Date.now()) / 86400000) * 86400 }}" },
                      @{ name = 'bucket_width'; value = '1d' },
                      @{ name = 'limit'; value = '180' } ) }
                    options = $completa }
    id = 'a7b8c9d0-0007-4a00-8a00-saldoopenai7'; name = 'Leer Gasto'; type = 'n8n-nodes-base.httpRequest'; typeVersion = 4; position = @(880,300)
    onError = 'continueRegularOutput'; alwaysOutputData = $true
  },
  [ordered]@{
    parameters = @{ jsCode = $decidirCode }
    id = 'a7b8c9d0-0008-4a00-8a00-saldoopenai8'; name = 'Decidir'; type = 'n8n-nodes-base.code'; typeVersion = 2; position = @(1056,300)
  },
  [ordered]@{
    # Si Redis falla al guardar, el aviso sale igual.
    parameters = @{ operation = 'set'; key = $CLAVE; value = '={{ $json.estado }}'; keyType = 'string' }
    id = 'a7b8c9d0-0009-4a00-8a00-saldoopenai9'; name = 'Guardar Estado'; type = 'n8n-nodes-base.redis'; typeVersion = 1; position = @(1232,300)
    onError = 'continueRegularOutput'; alwaysOutputData = $true; credentials = $redisCred
  },
  [ordered]@{
    parameters = @{ conditions = @{ boolean = @( @{ value1 = "={{ !!`$('Decidir').first().json.texto }}"; value2 = '={{true}}' } ) } }
    id = 'a7b8c9d0-0010-4a00-8a00-saldoopena10'; name = 'Hay Aviso?'; type = 'n8n-nodes-base.if'; typeVersion = 1; position = @(1408,300)
  },
  [ordered]@{
    parameters = @{ resource = 'message'; operation = 'sendMessage'; chatId = $CHAT_KELVIN; text = "={{ `$('Decidir').first().json.texto }}"
                    additionalFields = @{ append_attribution = $false; disable_web_page_preview = $true } }
    id = 'a7b8c9d0-0011-4a00-8a00-saldoopena11'; name = 'Avisar por Telegram'; type = 'n8n-nodes-base.telegram'; typeVersion = 1.2; position = @(1584,300)
    webhookId = 'a7b8c9d0-0111-4a00-8a00-saldoopenait'
    retryOnFail = $true; maxTries = 3; waitBetweenTries = 3000; credentials = $tgCred
  }
)

$sigue = { param($n) @{ main = @( ,@( @{ node = $n; type = 'main'; index = 0 } ) ) } }
$connections = [ordered]@{
  'Cada 30 Minutos'     = & $sigue 'Leer Estado'
  'Anotar Saldo'        = & $sigue 'Preparar Saldo'
  'Preparar Saldo'      = & $sigue 'Guardar Saldo Nuevo'
  'Guardar Saldo Nuevo' = & $sigue 'Leer Estado'
  'Leer Estado'         = & $sigue 'Probar OpenAI'
  'Probar OpenAI'       = & $sigue 'Leer Gasto'
  'Leer Gasto'          = & $sigue 'Decidir'
  'Decidir'             = & $sigue 'Guardar Estado'
  'Guardar Estado'      = & $sigue 'Hay Aviso?'
  'Hay Aviso?'          = & $sigue 'Avisar por Telegram'
}

$wf = [ordered]@{
  name = 'Alarma de saldo de OpenAI'
  nodes = $nodes
  connections = $connections
  settings = [ordered]@{ executionOrder = 'v1'; timezone = 'America/Guayaquil' }
}
$salida = Join-Path $PSScriptRoot 'workflow_saldo_openai.json'
$json = $wf | ConvertTo-Json -Depth 40
[System.IO.File]::WriteAllText($salida, $json, $utf8)
Write-Host ('JSON generado: ' + $salida + ' | nodos: ' + $nodes.Count)
