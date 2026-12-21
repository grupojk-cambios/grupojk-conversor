# ============================================================================
#  WORKFLOW "Apertura y cierre automatico CAMBIOSJK"
#  Pone en workflow_apertura_cierre.json el horario de horario_jk.js (nodo "Logica Apertura/Cierre").
#  El resto del workflow (envios, avisos de fallas) sigue viviendo en ese JSON y no se toca.
#  Se sube con scripts\desplegar_apertura.ps1. Este archivo se mantiene 100% ASCII.
# ============================================================================
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'horario_jk.ps1')
$utf8 = New-Object System.Text.UTF8Encoding($false)
$codigo = $horarioJs + "`n" + [System.IO.File]::ReadAllText((Join-Path $PSScriptRoot 'apertura_cierre_logica.js'), $utf8).Replace("`r`n", "`n").TrimEnd()
$archivo = Join-Path $PSScriptRoot 'workflow_apertura_cierre.json'
$json = [System.IO.File]::ReadAllText($archivo, $utf8)
$rx = [regex]'"jsCode":\s*"(?:[^"\\]|\\.)*"(?=\s*\},\s*"id":\s*"f7491209-2e2f-4f7d-bd0c-5d131e12e25b")'
if ($rx.Matches($json).Count -ne 1) { throw 'No encontre el nodo "Logica Apertura/Cierre" en workflow_apertura_cierre.json' }
$literal = '"jsCode": ' + (ConvertTo-Json -InputObject ([string]$codigo) -Compress)
$json = $rx.Replace($json, [System.Text.RegularExpressions.MatchEvaluator]{ param($m) $literal })
[System.IO.File]::WriteAllText($archivo, $json, $utf8)
Write-Host ('JSON actualizado: ' + $archivo)
