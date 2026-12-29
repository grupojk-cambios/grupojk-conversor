# ============================================================================
#  WORKFLOW "Poner la cuenta de Ecuador de hoy"  (Cambios JK)
# ============================================================================
#  Pedido de Kelvin (22/12): cuando la cuenta de Ecuador (MAYOR) que toca hoy no se puede usar, poner otra con un clic.
#
#  Se corre A MANO en n8n ("Execute workflow"); no se activa. Se escriben los ultimos 4 numeros de la cuenta en el
#  nodo "ESCRIBE AQUI la cuenta" y el workflow INTERCAMBIA en la hoja la fila de esa cuenta con la de la que toca hoy.
#  Al ser un intercambio, los demas dias no se mueven. Para deshacerlo: correrlo otra vez con la cuenta de antes.
#
#  Que cuenta toca hoy lo decide EL MISMO bloque del bot (build_ia_atencion.ps1, "CUENTAS con ROTACION DIARIA"), copiado tal
#  cual al construir: si ese bloque cambia, hay que volver a construir y desplegar este tambien.
#  No escribe nada si la cuenta esta en NO, es de DETAL, no existe, se repite, o no puede salir hoy (fin de semana).
#
#  Genera workflow_poner_cuenta_hoy.json. Se sube con scripts\desplegar_poner_cuenta_hoy.ps1. Prueba: test_poner_cuenta_hoy.mjs
# ============================================================================
$ErrorActionPreference = 'Stop'

$SHEET_ID   = '1bkLLIh0i1ml9KOEl_QiCNIWlQVFErfjtPTnLNYfAp5s'
$SHEET_GID  = '908170655'      # pestana de cuentas (por gid: aunque le cambien el nombre sigue sirviendo)
$googleCred = @{ googleApi = @{ id = 'U7Rjn3kLCG7tpE3G'; name = 'Google Sheets Tasas JK proveedores' } }

# --- el lector de CSV y la cuenta del dia, del bot del detal ---
$ia = [System.IO.File]::ReadAllText((Join-Path $PSScriptRoot 'build_ia_atencion.ps1'), [System.Text.Encoding]::UTF8).Replace("`r`n", "`n")
function Cortar($ini, $fin, $extra){
  $i = $ia.IndexOf($ini); if($i -lt 0){ throw "No encontre '$ini' en build_ia_atencion.ps1" }
  $j = $ia.IndexOf($fin, $i); if($j -lt 0){ throw "No encontre el final de '$ini' en build_ia_atencion.ps1" }
  return $ia.Substring($i, $j + $extra - $i)
}
$parseCsv = Cortar 'function parseCSV(text){' "`n}`n" 3
$bloque   = Cortar '// ===== CUENTAS con ROTACION DIARIA' '// ===== PERFIL DEL CLIENTE' 0
. (Join-Path $PSScriptRoot 'cierres_jk.ps1')
$bloque = $bloque.Replace('__CIERRES_JK__', $cierresJs)

$comunJs = @'
__PARSE_CSV__
const turnoLeido = () => $('Redis Leer Turno Cuentas').first().json.turno;
// Numero de fila de la cuenta de Ecuador (MAYOR) que toca HOY. Usa el bloque del bot tal cual; en vez de los datos de cada
// cuenta se le pasa "FILA:39", para saber cual escogio.
function filaDeHoy(filas){
  const q = v => '"' + String(v === undefined || v === null ? '' : v).replace(/"/g, '""') + '"';
  const csv = ['Pais,Metodo,Disponible,Datos,Notas,Tipo'].concat(filas.map(f =>
    [f.Pais, f.Metodo, f.Disponible, String(f.Datos || '').trim() ? 'FILA:' + f.row_number : '', '', f.Tipo].map(q).join(','))).join('\n');
  const escogida = (function(){
    // el turno corregido (29/12, turno_cuentas_jk.js); la cuenta fijada del sabado se busca por su fila
    let turno = null;
    try { const t0 = turnoLeido(), t1 = typeof t0 === 'string' ? JSON.parse(t0) : t0, fijas = {}, ll = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
      for (const d in (t1.fijas || {})){ const f = filas.find(x => ll(x.Metodo) + '|' + (String(x.Datos || '').match(/\d[\d\s-]{4,}\d/) || [''])[0].replace(/\D/g, '') === t1.fijas[d]); if (f) fijas[d] = ll(f.Metodo) + '|fila:' + f.row_number; }
      turno = { corr: t1.corr, fijas };
    } catch(e){}
    const $ = n => ({ first: () => ({ json: n === 'Redis Leer Turno Cuentas' ? { turno } : { data: csv } }) });
    const modo = 'mayor', memoria = {}, respaldo = {}, HORAS_RESPALDO_CUENTAS = 0, copiaVigente = () => false;
__BLOQUE_CUENTAS__
    return cuentas.find(c => normTxt(c.Pais) === 'ecuador');
  })();
  const m = escogida && /FILA:(\d+)/.exec(escogida.Datos);
  return m ? Number(m[1]) : 0;
}
const numeroCuenta = f => (/\d{5,}/.exec(String(f.Datos || '')) || [''])[0];
const nombreCuenta = f => String(f.Notas || f.Metodo || '').trim() + ' (…' + numeroCuenta(f).slice(-4) + ')';
const esEcuador = f => String(f.Pais || '').trim().toLowerCase() === 'ecuador';
'@
$comunJs = $comunJs.Replace('__PARSE_CSV__', $parseCsv).Replace('__BLOQUE_CUENTAS__', $bloque)

$calcularCode = $comunJs + @'

const filas = $input.all().map(i => i.json);
const pedida = String($('ESCRIBE AQUÍ la cuenta').first().json.ultimos4 || '').replace(/\D/g, '');
if (pedida.length < 4) throw new Error('Escribe los últimos 4 números de la cuenta en el nodo "ESCRIBE AQUÍ la cuenta". No se cambió nada.');
for (const col of ['Pais','Metodo','Disponible','Datos','Notas','Tipo'])
  if (!filas.length || !(col in filas[0])) throw new Error('La hoja no trae la columna "' + col + '". No se cambió nada.');

// El detal (varias cuentas en una sola fila) no cuenta: esto es solo para el MAYOR
const esMayor = f => !/detal/i.test(String(f.Tipo || '')) || /mayor/i.test(String(f.Tipo || ''));
const halladas = filas.filter(f => esEcuador(f) && esMayor(f) && numeroCuenta(f).endsWith(pedida));
if (!halladas.length) throw new Error('No hay ninguna cuenta de Ecuador MAYOR que termine en ' + pedida + '. No se cambió nada.');
if (halladas.length > 1) throw new Error('Hay ' + halladas.length + ' cuentas de Ecuador que terminan en ' + pedida + ' (filas ' + halladas.map(f => f.row_number).join(', ') + '). Escribe más números, o borra la repetida. No se cambió nada.');
const nueva = halladas[0];
if (!/^s/i.test(String(nueva.Disponible || '').trim())) throw new Error(nombreCuenta(nueva) + ' está en NO en la hoja (fila ' + nueva.row_number + '). Si de verdad se puede usar, ponla en SI primero. No se cambió nada.');

const hoy = filaDeHoy(filas);
if (!hoy) throw new Error('Hoy no toca ninguna cuenta de Ecuador MAYOR (revisa los SI de la hoja). No se cambió nada.');
if (hoy === nueva.row_number) return [{ json: { resultado: '✅ ' + nombreCuenta(nueva) + ' ya es la cuenta de hoy (fila ' + hoy + ' de la hoja). No hizo falta cambiar nada.' } }];

// Intercambio: cada fila se queda en su sitio y cambia su contenido. Solo van las 6 columnas de la hoja.
const vieja = filas.find(f => f.row_number === hoy);
const con = (f, fila) => ({ row_number: fila, Pais: f.Pais, Metodo: f.Metodo, Disponible: f.Disponible, Datos: f.Datos, Notas: f.Notas, Tipo: f.Tipo });
const cambios = [con(nueva, hoy), con(vieja, nueva.row_number)];
// Antes de escribir se comprueba que con el cambio de verdad salga esa cuenta
const despues = filas.map(f => cambios.find(c => c.row_number === f.row_number) || f);
if (filaDeHoy(despues) !== hoy) throw new Error(nombreCuenta(nueva) + ' no puede salir hoy: de lunes a jueves van las que NO son Banco Pichincha ni Banco Guayaquil, y de viernes a domingo solo esas dos. No se cambió nada.');
return cambios.map(json => ({ json }));
'@

$comprobarCode = $comunJs + @'

const filas = $input.all().map(i => i.json);
const pedida = String($('ESCRIBE AQUÍ la cuenta').first().json.ultimos4 || '').replace(/\D/g, '');
const f = filas.find(x => x.row_number === filaDeHoy(filas));
if (!f || !numeroCuenta(f).endsWith(pedida)) throw new Error('OJO: se escribió en la hoja, pero hoy tocaría ' + (f ? nombreCuenta(f) : 'ninguna cuenta') + '. Revisa la hoja (se deshace en Archivo > Historial de versiones).');
const antes = $('Calcular Cambio').all().map(i => i.json)[1];
return [{ json: { resultado: '✅ Listo: la cuenta de Ecuador de hoy es ' + nombreCuenta(f) + '. Espera unos 5 minutos a que Google la publique.',
  para_deshacer: 'Corre esto otra vez con ' + numeroCuenta(antes) + ' (' + nombreCuenta(antes) + ')' } }];
'@

$nota = @'
## Poner la cuenta de Ecuador de hoy (MAYOR)
Sirve para cuando la cuenta que toca hoy no se puede usar.

1. Abre el nodo **ESCRIBE AQUÍ la cuenta** y pon los **últimos 4 números** de la cuenta que quieres.
2. Dale al botón **Execute workflow** (abajo).
3. Mira el resultado en el último nodo. Si sale en rojo, ahí dice por qué, y casi siempre no se cambió nada.

Intercambia en la hoja esa cuenta con la de hoy; los demás días quedan igual. **No hay que activarlo.**

Credenciales: Google Sheets Tasas JK proveedores y Redis memoria para Cambios JK.
'@

$hoja = @{ __rl = $true; mode = 'id'; value = $SHEET_GID }
$doc  = @{ __rl = $true; mode = 'id'; value = $SHEET_ID }
$P = 'ce000000-0000-4000-9000-'
$nodes = @(
  [ordered]@{
    parameters = @{ content = $nota; height = 340; width = 560 }
    id = ($P + 'cuentahoy000'); name = 'Nota'; type = 'n8n-nodes-base.stickyNote'; typeVersion = 1; position = @(0,-120)
  },
  [ordered]@{
    parameters = @{}
    id = ($P + 'cuentahoy001'); name = 'Al darle clic'; type = 'n8n-nodes-base.manualTrigger'; typeVersion = 1; position = @(0,300)
  },
  [ordered]@{
    parameters = @{ assignments = @{ assignments = @( [ordered]@{ id = 'ult4'; name = 'ultimos4'; value = ''; type = 'string' } ) }; options = @{} }
    id = ($P + 'cuentahoy002'); name = 'ESCRIBE AQUÍ la cuenta'; type = 'n8n-nodes-base.set'; typeVersion = 3.4; position = @(220,300)
  },
  [ordered]@{
    parameters = [ordered]@{ operation = 'get'; key = 'turnoCuentasJK'; keyType = 'string'; propertyName = 'turno'; options = @{} }
    id = ($P + 'cuentahoy009'); name = 'Redis Leer Turno Cuentas'; type = 'n8n-nodes-base.redis'; typeVersion = 1; position = @(330,480)
    onError = 'continueRegularOutput'; alwaysOutputData = $true; credentials = [ordered]@{ redis = [ordered]@{ id = 'SKkvpS5A65SOcmJs'; name = 'Redis memoria para Cambios JK' } }
  },
  [ordered]@{
    parameters = [ordered]@{ authentication = 'serviceAccount'; resource = 'sheet'; operation = 'read'; documentId = $doc; sheetName = $hoja
      options = @{ dataLocationOnSheet = @{ values = @{ rangeDefinition = 'detectAutomatically'; readRowsUntil = 'lastRowInSheet' } } } }   # la hoja tiene filas vacias en el medio
    id = ($P + 'cuentahoy003'); name = 'Leer Hoja'; type = 'n8n-nodes-base.googleSheets'; typeVersion = 4.5; position = @(440,300)
    credentials = $googleCred
  },
  [ordered]@{
    parameters = @{ jsCode = $calcularCode }
    id = ($P + 'cuentahoy004'); name = 'Calcular Cambio'; type = 'n8n-nodes-base.code'; typeVersion = 2; position = @(660,300)
  },
  [ordered]@{
    parameters = @{ conditions = @{ options = @{ caseSensitive = $true; leftValue = ''; typeValidation = 'loose'; version = 2 }; combinator = 'and'
      conditions = @( [ordered]@{ id = 'hay-cambio'; leftValue = '={{ !!$json.row_number }}'; rightValue = ''; operator = @{ type = 'boolean'; operation = 'true'; singleValue = $true } } ) }; options = @{} }
    id = ($P + 'cuentahoy005'); name = '¿Hay que Cambiar?'; type = 'n8n-nodes-base.if'; typeVersion = 2.2; position = @(880,300)
  },
  [ordered]@{
    # RAW: el texto queda en la hoja tal cual (sin que Google lo convierta en numero ni le quite ceros)
    parameters = [ordered]@{ authentication = 'serviceAccount'; resource = 'sheet'; operation = 'update'; documentId = $doc; sheetName = $hoja
      columns = @{ mappingMode = 'autoMapInputData'; matchingColumns = @('row_number'); value = @{}; schema = @() }; options = @{ cellFormat = 'RAW' } }
    id = ($P + 'cuentahoy006'); name = 'Intercambiar Filas'; type = 'n8n-nodes-base.googleSheets'; typeVersion = 4.5; position = @(1100,280)
    credentials = $googleCred
  },
  [ordered]@{
    parameters = [ordered]@{ authentication = 'serviceAccount'; resource = 'sheet'; operation = 'read'; documentId = $doc; sheetName = $hoja
      options = @{ dataLocationOnSheet = @{ values = @{ rangeDefinition = 'detectAutomatically'; readRowsUntil = 'lastRowInSheet' } } } }   # la hoja tiene filas vacias en el medio
    id = ($P + 'cuentahoy007'); name = 'Leer Hoja Otra Vez'; type = 'n8n-nodes-base.googleSheets'; typeVersion = 4.5; position = @(1320,280)
    executeOnce = $true
    credentials = $googleCred
  },
  [ordered]@{
    parameters = @{ jsCode = $comprobarCode }
    id = ($P + 'cuentahoy008'); name = 'Comprobar'; type = 'n8n-nodes-base.code'; typeVersion = 2; position = @(1540,280)
  }
)
function C($destino){ return @{ main = @( ,@( @{ node = $destino; type = 'main'; index = 0 } ) ) } }
$connections = [ordered]@{
  'Al darle clic'          = (C 'ESCRIBE AQUÍ la cuenta')
  'ESCRIBE AQUÍ la cuenta' = (C 'Redis Leer Turno Cuentas')
  'Redis Leer Turno Cuentas' = (C 'Leer Hoja')
  'Leer Hoja'              = (C 'Calcular Cambio')
  'Calcular Cambio'        = (C '¿Hay que Cambiar?')
  '¿Hay que Cambiar?'      = (C 'Intercambiar Filas')
  'Intercambiar Filas'     = (C 'Leer Hoja Otra Vez')
  'Leer Hoja Otra Vez'     = (C 'Comprobar')
}
$wf = [ordered]@{ name = 'Poner la cuenta de Ecuador de hoy'; nodes = $nodes; connections = $connections
                  settings = [ordered]@{ executionOrder = 'v1'; timezone = 'America/Guayaquil' } }
$salida = Join-Path $PSScriptRoot 'workflow_poner_cuenta_hoy.json'
[System.IO.File]::WriteAllText($salida, ($wf | ConvertTo-Json -Depth 40), (New-Object System.Text.UTF8Encoding($false)))
Write-Host ('JSON generado: ' + $salida + ' | nodos: ' + $nodes.Count)
