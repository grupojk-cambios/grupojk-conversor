# ============================================================================
#  DETAL A GRUPOS DE PAIS (17/12, Kelvin) - pieza compartida de los build
# ============================================================================
#  Arma el codigo que se mete en los nodos de Code del detal (Revisar Operacion, Armar Filas Noche, Separar Cuentas):
#
#    const DESTINO_DETAL = (function(){
#      ...el lector de cuentas del MAYOR, copiado TAL CUAL de build_mayor.ps1 (de 'function aNumero(s){' hasta
#         'function esAncla(linea){'): entenderBloque, paisDe, extraerMontos, PAISES_EXPLICITOS...
#      ...el motor de la app (src/motor.js), solo si hace falta calcular el monto local...
#      ...detal_paises.js (las reglas del detal)...
#      return { ... };
#    })();
#
#  Va todo ENCERRADO en una funcion para que sus nombres (aNumero, minus, PISTA...) no choquen con los del nodo.
#  Si el mayor cambia su lector, el detal lo recibe al volver a construir. Si ya no encuentra lo que necesita, el
#  build se para con un error (mejor que desplegar algo roto).
#  Se usa con:  . (Join-Path $PSScriptRoot 'detal_paises.ps1')  y luego  Get-DestinoDetalJs $PSScriptRoot $true
#  (este archivo va sin acentos a proposito: PowerShell 5.1 lo lee bien sin BOM)
# ============================================================================

function Get-DestinoDetalJs([string]$raiz, [bool]$conMotor) {
  $utf8 = New-Object System.Text.UTF8Encoding($false)
  $mayor = [IO.File]::ReadAllText((Join-Path $raiz 'build_mayor.ps1'), $utf8).Replace("`r`n", "`n")
  $ini = $mayor.IndexOf('function aNumero(s){')
  $fin = $mayor.IndexOf('function esAncla(linea){')
  if ($ini -lt 0 -or $fin -le $ini) { throw 'No encuentro el lector del mayor en build_mayor.ps1 (de function aNumero a function esAncla).' }
  $lector = $mayor.Substring($ini, $fin - $ini)
  foreach ($f in @('function entenderBloque(', 'function paisDe(', 'function extraerMontos(', 'const PAISES_EXPLICITOS')) {
    if (-not $lector.Contains($f)) { throw ("El lector del mayor ya no trae '" + $f + "': revisar detal_paises.ps1.") }
  }
  $mMinus = [regex]::Match($mayor, '(?m)^const minus = .*$')
  $mDigitos = [regex]::Match($mayor, '(?m)^const digitos = .*$')
  if (-not $mMinus.Success -or -not $mDigitos.Success) { throw 'No encuentro const minus / const digitos en build_mayor.ps1.' }

  $detal = [IO.File]::ReadAllText((Join-Path $raiz 'detal_paises.js'), $utf8).Replace("`r`n", "`n")
  if ($detal.Length -gt 0 -and [int][char]$detal[0] -eq 0xFEFF) { $detal = $detal.Substring(1) }

  $motor = ''
  if ($conMotor) {
    $motor = [IO.File]::ReadAllText((Join-Path $raiz 'src\motor.js'), $utf8).Replace("`r`n", "`n")
    if ($motor.Length -gt 0 -and [int][char]$motor[0] -eq 0xFEFF) { $motor = $motor.Substring(1) }
    $motor = $motor -replace '(?m)^export\s+function\s+', 'function '
    if ($motor -match '(?m)^\s*(export|import)\s') { throw 'src/motor.js tiene import/export que no supe quitar.' }
  }

  $partes = @(
    '// ===== DETAL A GRUPOS DE PAIS (17/12): ver detal_paises.js. Lo de adentro es el lector del MAYOR tal cual + el motor + las reglas del detal =====',
    'const DESTINO_DETAL = (function(){',
    $mMinus.Value,
    $mDigitos.Value,
    "const PISTA = { bancoEC: '', pais: null };   // en el detal no hay grupo que de pistas",
    $lector,
    $motor,
    $detal,
    'return { decidirCuenta, destinoDeCuenta, ciudadEfectivo, paisesNombrados, dudaDePais, preguntaPais, respuestaPais, origenDelDeposito, textoParaPais, repartirPorPais, jidDelGrupoDetal, GRUPO_DE_PAIS_DETAL };',
    '})();'
  )
  return ($partes -join "`n")
}
