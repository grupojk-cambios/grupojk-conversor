# ============================================================================
#  HORARIO DE CAMBIOS JK: carga horario_jk.js (el horario habitual y los EVENTUALES, como el navideno).
#  Se usa con ". .\horario_jk.ps1" y deja listo $horarioJs para reemplazar __HORARIO_JK__.
#
#  Para cambiar horas, o encender / apagar un horario eventual: editar SOLO horario_jk.js y despues construir y
#  desplegar: debounce_admin, ia_atencion, mayor, mayor_alertas, mayor_noche, liberar(_noche), apertura(_cierre), avisos_cuentas,
#  y por los dias cerrados (cierres_jk.ps1) tambien operadoras y poner_cuenta_hoy.
#  Pruebas: node test_horario.mjs y node test_horario_eventual.mjs
#  Este archivo se mantiene 100% ASCII.
# ============================================================================
$horarioJs = [System.IO.File]::ReadAllText((Join-Path $PSScriptRoot 'horario_jk.js'), [System.Text.Encoding]::UTF8).Replace("`r`n", "`n").TrimEnd()

# Los workflows que se disparan "al abrir" o "al cerrar" revisan cada media hora si es el momento: asi siguen
# cualquier horario sin tocar sus relojes. $minutos = cuantos minutos despues de la hora corre el reloj.
$tocaAbrirJs = $horarioJs + "`n" + @'
// Solo sigue si ACABAMOS de abrir (en los ultimos 30 minutos). Un dia cerrado no sigue nunca.
// Si Kelvin lo ejecuta a mano en n8n ("Execute workflow"), sigue siempre.
let aMano = false;
try { aMano = $execution.mode === 'test'; } catch(e){}
const ecAhora = new Date(Date.now() - 5 * 3600000);
const horasAhora = ecAhora.getUTCHours() + ecAhora.getUTCMinutes() / 60;
const rangoHoy = horarioDe(Date.now()).rango;
const acabaDeAbrir = Boolean(rangoHoy) && horasAhora >= rangoHoy[0] && horasAhora < rangoHoy[0] + 0.5;
return (aMano || acabaDeAbrir) ? [{ json: { abre: true } }] : [];
'@.Replace("`r`n", "`n")
$cronAlAbrir = '0 5,35 6-13 * * *'
