# ============================================================================
#  LOS DIAS CERRADOS NO GASTAN TURNO: carga cierres_jk.js, ya al dia con horario_jk.js (scripts\anotar_cierres.mjs).
#  Se usa con ". .\cierres_jk.ps1" en los builds que copian el bloque "CUENTAS con ROTACION DIARIA" y deja listo:
#    $cierresJs       = para reemplazar __CIERRES_JK__ dentro del bloque
#    $claveUsadaAntes = clave de Redis (expresion de n8n) de la cuenta que se uso el ultimo dia trabajado
#  Este archivo se mantiene 100% ASCII.
# ============================================================================
$antesDeCierre = (& node (Join-Path $PSScriptRoot 'scripts\anotar_cierres.mjs')) -join ''
if($LASTEXITCODE -ne 0 -or $antesDeCierre -notmatch '^\{.*\}$'){ throw 'No pude poner al dia cierres_jk.js (scripts\anotar_cierres.mjs).' }
$cierresJs = [System.IO.File]::ReadAllText((Join-Path $PSScriptRoot 'cierres_jk.js'), [System.Text.Encoding]::UTF8).TrimStart([char]0xFEFF).Replace("`r`n", "`n").TrimEnd()
$ayerEc = 'new Date(Date.now() - 29 * 3600000).toISOString().slice(0, 10)'
$claveUsadaAntes = "={{ 'cuentaUsadaMayor:' + ((" + $antesDeCierre + ")[" + $ayerEc + "] || " + $ayerEc + ") }}"
