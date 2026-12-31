# ============================================================================
#  WORKFLOW "Bot JK - Atencion al Cliente e IA"  (Cambios JK - Fase 4)
# ============================================================================
#  Sub-workflow independiente para atencion al cliente, consulta de tasas/cuentas,
#  deteccion de operaciones/aprobaciones y AI Agent con Calculadora (src/motor.js).
#
#  Genera workflow_ia_atencion.json. Se sube con scripts\desplegar_ia_atencion.ps1.
#  IMPORTANTE: guardar SIEMPRE con BOM UTF-8 (PowerShell 5.1 lo necesita).
# ============================================================================
$ErrorActionPreference = 'Stop'
$nodes = @(
  ,[ordered]@{
    parameters = [ordered]@{
      content = @'
## Bot JK - Atencion al Cliente e IA

Sub-workflow que recibe { body, jid, nombreCargado, tarifaCargada, esAdmin, textoLimpio, mensajeCombinado, mensajes }
desde el workflow principal, consulta tasas/cuentas/estado en Sheets y Redis, detecta comandos y operaciones,
invoca al AI Agent con Memoria y Calculadora (src/motor.js inyectado) y envía la respuesta por WhatsApp.

Se mantiene inactivo hasta que Kelvin lo publique manualmente en n8n.
'@
      height = 240
      width = 540
      color = 4
    }
    id = 'ia440000-0000-4a00-9a00-ianota000001'
    name = 'Nota'
    type = 'n8n-nodes-base.stickyNote'
    typeVersion = 1
    position = @(
      ,-300
      ,-260
    )
  }
  ,[ordered]@{
    parameters = [ordered]@{
      inputSource = 'passthrough'
    }
    id = 'ia440000-0001-4a00-9a00-iatrig000001'
    name = 'Cuando lo Llama el Bot'
    type = 'n8n-nodes-base.executeWorkflowTrigger'
    typeVersion = 1.1
    position = @(
      ,-300
      ,60
    )
  }
  ,[ordered]@{
    parameters = [ordered]@{
      options = [ordered]@{
        timeout = 10000
      }
      url = '={{ "https://docs.google.com/spreadsheets/d/e/2PACX-1vRwirpun5iWeuc7fc0mvv-nXQl-2ZyJMkOOJbNGLoh9U5qb5Hy9SRKnldeifWHp8a10MC1UK_0DU8co/pub?output=csv&nocache=" + $now.toMillis() }}'
    }
    id = 'd117ce37-c8f2-4d1d-8c17-2e2ac16dcc5a'
    name = 'Consultar Tasas'
    type = 'n8n-nodes-base.httpRequest'
    typeVersion = 4
    position = @(
      ,1600
      ,128
    )
    onError = 'continueRegularOutput'
    retryOnFail = $true
    maxTries = 2
    waitBetweenTries = 1000
    alwaysOutputData = $true
  }
  ,[ordered]@{
    parameters = [ordered]@{
      options = [ordered]@{
        timeout = 10000
      }
      url = 'https://docs.google.com/spreadsheets/d/e/2PACX-1vRwirpun5iWeuc7fc0mvv-nXQl-2ZyJMkOOJbNGLoh9U5qb5Hy9SRKnldeifWHp8a10MC1UK_0DU8co/pub?gid=908170655&single=true&output=csv'
    }
    id = 'e2f3a4b5-c6d7-4e88-9f00-cuentas00001'
    name = 'Consultar Cuentas'
    type = 'n8n-nodes-base.httpRequest'
    typeVersion = 4
    position = @(
      ,1690
      ,300
    )
    onError = 'continueRegularOutput'
    retryOnFail = $true
    maxTries = 2
    waitBetweenTries = 1000
    alwaysOutputData = $true
  }
  # Cuanto se atrasa el turno de las cuentas (29/12, turno_cuentas_jk.js): si un dia se repite la de ayer, el orden no se salta ninguna.
  ,[ordered]@{
    parameters = [ordered]@{ operation = 'get'; key = 'turnoCuentasJK'; keyType = 'string'; propertyName = 'turno'; options = @{} }
    type = 'n8n-nodes-base.redis'; typeVersion = 1; position = @(1690, 640); id = 'f8a9b0c1-6789-4d54-9e66-rgetturno001'; name = 'Redis Leer Turno Cuentas'
    executeOnce = $true; onError = 'continueRegularOutput'; alwaysOutputData = $true
    credentials = [ordered]@{ redis = [ordered]@{ id = 'SKkvpS5A65SOcmJs'; name = 'Redis memoria para Cambios JK' } }
  }
  # La cuenta que el equipo dijo para HOY en avisos ("hoy pasa la internacional de Dario", 22/12). Lo guarda "Avisos: pasar cuentas y tasas".
  ,[ordered]@{
    parameters = [ordered]@{
      operation = 'get'
      key = 'monedasJK'
      keyType = 'string'
      propertyName = 'monedas'
      options = @{}
    }
    type = 'n8n-nodes-base.redis'
    typeVersion = 1
    position = @(
      ,1690
      ,480
    )
    id = 'f8a9b0c1-6789-4d54-9e66-rgetcuenta01'
    name = 'Redis Leer Monedas'
    executeOnce = $true
    onError = 'continueRegularOutput'
    alwaysOutputData = $true
    credentials = [ordered]@{
      redis = [ordered]@{
        id = 'SKkvpS5A65SOcmJs'
        name = 'Redis memoria para Cambios JK'
      }
    }
  }
  ,[ordered]@{
    parameters = [ordered]@{
      tableId = 'perfiles_mayor'
      limit = 1
      filterString = '={{ ''whatsapp=like.*'' + $(''Cuando lo Llama el Bot'').first().json.body.data.key.remoteJid.split(''@'')[0].replace(/\D/g,'''') }}'
      resource = 'row'
      filterType = 'string'
      operation = 'getAll'
      returnAll = $false
    }
    id = 'ab12cd34-ef56-4789-9abc-supamayor001'
    name = 'Consultar Mayorista'
    type = 'n8n-nodes-base.supabase'
    typeVersion = 1
    position = @(
      ,1780
      ,300
    )
    onError = 'continueRegularOutput'
    alwaysOutputData = $true
    credentials = [ordered]@{
      supabaseApi = [ordered]@{
        id = 'JCvvp9JkZ15OpA9E'
        name = 'Supabase Cambios JK'
      }
    }
  }
  ,[ordered]@{
    parameters = [ordered]@{
      tableId = 'transacciones'
      limit = 15
      filterString = '={{ ''whatsapp_cliente=like.*'' + $(''Cuando lo Llama el Bot'').first().json.body.data.key.remoteJid.split(''@'')[0].replace(/\D/g,'''') }}'
      resource = 'row'
      filterType = 'string'
      operation = 'getAll'
      returnAll = $false
    }
    id = 'cd34ef56-ab78-4890-9cde-supacliente1'
    name = 'Consultar Cliente'
    type = 'n8n-nodes-base.supabase'
    typeVersion = 1
    position = @(
      ,1820
      ,300
    )
    onError = 'continueRegularOutput'
    alwaysOutputData = $true
    credentials = [ordered]@{
      supabaseApi = [ordered]@{
        id = 'JCvvp9JkZ15OpA9E'
        name = 'Supabase Cambios JK'
      }
    }
  }
  ,[ordered]@{
    parameters = [ordered]@{
      operation = 'get'
      key = '={{ ''modoAdmin:'' + $(''Cuando lo Llama el Bot'').first().json.body.data.key.remoteJid }}'
      keyType = 'string'
      propertyName = 'modoAdmin'
      options = @{}
    }
    type = 'n8n-nodes-base.redis'
    typeVersion = 1
    position = @(
      ,1840
      ,300
    )
    id = 'f8a9b0c1-6789-4d54-9e66-rgetmodo0001'
    name = 'Redis Leer Modo Admin'
    credentials = [ordered]@{
      redis = [ordered]@{
        id = 'SKkvpS5A65SOcmJs'
        name = 'Redis memoria para Cambios JK'
      }
    }
  }
  ,[ordered]@{
    parameters = [ordered]@{
      jsCode = @'
// === JK Remesas - Procesamiento de tasas (espejo de la app JK Conversor) ===
function parseCSV(text){
  // Parser robusto: respeta comillas y celdas MULTI-LINEA (ej. cuentas con banco/numero/titular en renglones).
  const Q = '"';
  const rows=[]; let row=[]; let cur=''; let inQ=false;
  for (let i=0; i<text.length; i++){
    const c = text[i];
    if (inQ){ if (c===Q){ if (text[i+1]===Q){ cur+=Q; i++; } else inQ=false; } else cur+=c; }
    else { if (c===Q) inQ=true; else if (c===',') { row.push(cur); cur=''; } else if (c==='\r') { } else if (c==='\n') { row.push(cur); rows.push(row); row=[]; cur=''; } else cur+=c; }
  }
  if (cur.length>0 || row.length>0){ row.push(cur); rows.push(row); }
  return rows.map(r => r.map(s => s.trim())).filter(r => r.some(c => c.length>0));
}
function num(s){ if(s===undefined||s===null||s==='') return 0; let v=String(s).replace(/\s/g,'').replace(',', '.'); const n=parseFloat(v); return isNaN(n)?0:n; }
function numN(s){ if(s===undefined||s===null||String(s).trim()==='') return null; const n=parseFloat(String(s).replace(/\s/g,'').replace(',', '.')); return isNaN(n)?null:n; }

const httpItem = $('Consultar Tasas').first();
let csv = (httpItem && httpItem.json && httpItem.json.data) ? String(httpItem.json.data) : '';

// ===== GOOGLE SHEETS LENTO O CAIDO: SE USA LA ULTIMA COPIA BUENA =====
// El 23/11 Google tardo 4 minutos en dar las cuentas y una clienta recibio su respuesta 5 minutos tarde.
// Las dos consultas a la hoja ahora tienen tope de tiempo; si no contestan (o devuelven algo que no es la
// hoja), se usa la copia de la ultima lectura buena, que el bot guarda en su memoria. Una tasa vieja puede
// estar mal, asi que esa copia solo vale HORAS_RESPALDO_TASAS; la de las cuentas, mas.
const HORAS_RESPALDO_TASAS = 3;
const HORAS_RESPALDO_CUENTAS = 24;
let memoria = {};
try { if (typeof $getWorkflowStaticData === 'function') memoria = $getWorkflowStaticData('global') || {}; } catch(e){ memoria = {}; }
const respaldo = { tasas: false, cuentas: false };
const copiaVigente = (texto, ts, horas) => !!texto && typeof ts === 'number' && (Date.now() - ts) <= horas * 3600000;
const tasasBuenas = t => { try { return parseCSV(String(t || '')).slice(1).some(r => (r[0]||'').trim() && (num(r[1]) > 0 || num(r[3]) > 0)); } catch(e){ return false; } };
if (tasasBuenas(csv)){
  if (memoria.csvTasas !== csv) memoria.csvTasas = csv;
  if (!memoria.csvTasasTs || Date.now() - memoria.csvTasasTs > 60000) memoria.csvTasasTs = Date.now();   // como mucho 1 escritura por minuto
} else if (copiaVigente(memoria.csvTasas, memoria.csvTasasTs, HORAS_RESPALDO_TASAS) && tasasBuenas(memoria.csvTasas)){
  csv = String(memoria.csvTasas); respaldo.tasas = true;
}

const APP_URL = 'https://grupojk-cambios.github.io/grupojk-conversor/';

// ====== LISTA MANUAL DE MAYORISTAS (respaldo opcional, EDITAR AQUI) ======
// Numeros de WhatsApp mayoristas (solo digitos, con codigo de pais).
// Ejemplo: const MAYORISTAS = ['584121234567', '593961230380'];
const MAYORISTAS = [];
// ================================================

let jid = '';
try { jid = $('Cuando lo Llama el Bot').first().json.body.data.key.remoteJid || ''; } catch(e) { jid = ''; }
const senderDigits = String(jid).replace(/\D/g,'');
let esMayorista = MAYORISTAS.some(n => { const d=String(n).replace(/\D/g,''); return d && (senderDigits===d || senderDigits.endsWith(d)); });
// Supabase: si el numero esta registrado en la tabla perfiles_mayor (registro via app) -> mayorista.
// Si el nodo "Consultar Mayorista" falla o no tiene credencial, esto queda en false y se usa detal (seguro).
if (!esMayorista) {
  try {
    const filasMayor = $('Consultar Mayorista').all();
    esMayorista = filasMayor.some(it => it.json && (it.json.id || it.json.whatsapp));
  } catch(e) {}
}
// Si Kelvin lo cargo en clientes_bot_detal, su tarifa es detal: eso MANDA sobre perfiles_mayor.
// (clientes_bot_mayor ya no existe desde el 26/11: el mayor se atiende por sus grupos.)
// Si no esta cargado (filtro apagado, o Supabase caido) queda lo de arriba, como antes.
let tarifaCargada = '';
try { tarifaCargada = String($('Cuando lo Llama el Bot').first().json.tarifaCargada || ''); } catch(e){}
if (tarifaCargada === 'mayor') esMayorista = true;
else if (tarifaCargada === 'detal') esMayorista = false;

// Admin (Supabase perfiles_detal role='admin'): puede fijar su propia tarifa con "modo mayor"/"modo detal"
// (ver nodo "Detectar Comando Admin"). Mientras no elija, ve tarifa detal por defecto.
let esAdminSender = false;
try { esAdminSender = !!$('Cuando lo Llama el Bot').first().json.esAdmin; } catch(e){}
let modoAdminGuardado = '';
try { modoAdminGuardado = String($('Redis Leer Modo Admin').first().json.modoAdmin || '').toLowerCase().trim(); } catch(e){}
const modo = esAdminSender
  ? ((modoAdminGuardado === 'mayor' || modoAdminGuardado === 'detal') ? modoAdminGuardado : 'detal')
  : (esMayorista ? 'mayor' : 'detal');

if(!csv){
  return [{ json: { lista:[], modo, esMayorista, appUrl:APP_URL, hayEfectivoVe:false, totalPaises:0, respaldo, error:'No se recibieron datos de tasas' } }];
}

const filas = parseCSV(csv);
const head = (filas[0]||[]).map(h=>String(h||'').toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g,''));
const idx = {
  factorEUR: head.findIndex(h=>h.includes('FACTOR EUR')||h.includes('VALOR EUR')),
  factorUSDT: head.findIndex(h=>h.includes('FACTOR USDT')||h.includes('VALOR USDT')),
  cod: head.findIndex(h=>h.includes('CODIGO')||h.includes('BANCO')),
  moneda: head.findIndex(h=>h.includes('NOMBRE')||h.includes('MONEDA')),
  mEMayor: head.findIndex(h=>h.includes('MARGEN ENVIO MAYOR')),
  mRMayor: head.findIndex(h=>h.includes('MARGEN RECIBO MAYOR')),
  mEVIP: head.findIndex(h=>h.includes('MARGEN ENVIO VIP')||h.trim()==='MARGEN VIP'||h.trim()==='VIP'),
  comVIP: head.findIndex(h=>h.includes('COMISION VIP')||h.includes('FEE VIP')),
  ciudades: head.findIndex(h=>h.includes('CIUDADES')), cruces:head.findIndex(h=>h.includes('CRUCES ESPECIALES')||h.includes('CRUCE ESPECIAL')), activo:head.findIndex(h=>h.includes('ACTIVO')),
};
const paises=[];
for(let i=1;i<filas.length;i++){
  const row=filas[i]; const nombre=(row[0]||'').trim(); if(!nombre) continue;
  // Margen: celda VACIA = 0 (igual que la app: parseVal('')=0). Solo default 6 si la columna no existe.
  const tE=num(row[1]); const mE=(row[2]!==undefined)?num(row[2]):6;
  const tR=num(row[3]); const mR=(row[4]!==undefined)?num(row[4]):6;
  if(tE===0 && tR===0) continue;
  const codigo = idx.cod!==-1 && row[idx.cod] ? row[idx.cod].toUpperCase() : nombre.substring(0,3).toUpperCase();
  paises.push({ nombre, codigo, moneda: idx.moneda!==-1 && row[idx.moneda] ? row[idx.moneda] : 'Divisa local', tasaProveedorEnvio:tE, margenEnvio:mE, tasaProveedorRecibo:tR, margenRecibo:mR, margenEnvioMayor: idx.mEMayor!==-1?numN(row[idx.mEMayor]):null, margenReciboMayor: idx.mRMayor!==-1?numN(row[idx.mRMayor]):null, margenEnvioVIP: idx.mEVIP!==-1?numN(row[idx.mEVIP]):null, comisionVIP: idx.comVIP!==-1?numN(row[idx.comVIP]):null, factorEUR: (idx.factorEUR!==-1?num(row[idx.factorEUR]):0), factorUSDT: (idx.factorUSDT!==-1?num(row[idx.factorUSDT]):0), activo: idx.activo!==-1?estadoActivo(row[idx.activo]):'', crucesEspeciales: idx.cruces!==-1&&row[idx.cruces]?String(row[idx.cruces]).trim():'', ciudades: idx.ciudades!==-1 && row[idx.ciudades] ? String(row[idx.ciudades]).trim() : '' });
}

// Guardar datos crudos para la calculadora (mismo dato que el prompt)
try { const sd=$getWorkflowStaticData('global'); sd.paisesData = paises; } catch(e){}

// ---- MOTOR DE CALCULO: inyectado desde src/motor.js (fuente unica, compartida con la app) ----
__MOTOR_JK__
// Pais de referencia = Ecuador (la base USD del operador). Las tasas de la tabla se cruzan contra Ecuador,
// IGUAL que el Cotizador/Pizarra de la app (GeneradorEstados.jsx): suma de margenes, sin exceptuar ningun pais.
const ecuRef = paises.find(p => (p.nombre||'').toLowerCase()==='ecuador');
const lista = paises
  .filter(p => !/efectivo venezuela/i.test(p.nombre))
  .map(p => {
    let envio, recibo;
    if (!ecuRef || (p.nombre||'').toLowerCase()==='ecuador') { envio = calcularTasaEnvio(p, modo); recibo = calcularTasaRecibo(p, modo); }
    else { envio = calcularConversion(ecuRef, p, 1, paises, modo); recibo = calcularConversionInversa(p, ecuRef, 1, paises, modo); }
    const item = { Pais:p.nombre, Codigo:p.codigo, Moneda:p.moneda, Envio: envio && seEnvia(p)? Number(envio.toFixed(2)):'N/D', Recibo: recibo && seRecibe(p)? Number(recibo.toFixed(2)):'N/D', EsDolar: isCajaDolar(p) };
    if (modo === 'detal' && tieneTasaVIP(p) && seEnvia(p)) {
      let envioVIP = 0;
      if (!ecuRef || (p.nombre||'').toLowerCase()==='ecuador') { envioVIP = calcularTasaEnvioVIP(p); }
      else { const { tasaOrigenParaDolares: tOV, tasaDestinoDesdeDolares: tDV } = obtenerTasasProcesadas(ecuRef, p, paises, 'vip'); envioVIP = (1 / tOV) * tDV; }
      if (envioVIP > 0) { item.EnvioVIP = Number(envioVIP.toFixed(2)); item.ComisionVIP_USD = obtenerComisionVIP(p); }
    }
    return item;
  });

// Efectivo Venezuela = dolares en efectivo. El CSV trae varias filas "Efectivo Venezuela-Estado" o "Estado-Efectivo Venezuela" con sus Ciudades.
// IMPORTANTE: el precio PUEDE variar por ciudad, asi que leemos CADA fila por separado con SU propia tasa (NO se colapsa).
// Es 100% dinamico: cualquier fila nueva (otro estado/ciudad, u otro pais) entra sola sin tocar el codigo.
// (columna "País activo": la ciudad donde hoy no se entrega no se ofrece)
const evEntries = paises.filter(p=>/efectivo venezuela/i.test(p.nombre) && seEnvia(p));
const efectivoApagado = !evEntries.length && paises.some(p=>/efectivo venezuela/i.test(p.nombre));
let evUbicaciones = [];
if (evEntries.length) {
  evUbicaciones = evEntries.map(p => {
    const partesEv = String(p.nombre).split(/\s*-\s*/).map(s=>s.trim()).filter(Boolean);
    const estado = partesEv.find(s=>!/^efectivo\s+ven(ezuela)?$/i.test(s)) || '';
    const ciudades = p.ciudades ? String(p.ciudades).split(',').map(c=>c.trim()).filter(Boolean) : [];
    return { estado, ciudades, envio: calcularTasaEnvio(p, modo)? Number(calcularTasaEnvio(p, modo).toFixed(2)) : 'N/D', recibo: calcularTasaRecibo(p, modo)? Number(calcularTasaRecibo(p, modo).toFixed(2)) : 'N/D' };
  });
}
const hayEfectivoVe = evEntries.length>0;

// ===== CUENTAS con ROTACION DIARIA (1 cuenta por pais por dia) =====
let cuentasCsv = '';
try { cuentasCsv = String($('Consultar Cuentas').first().json.data || ''); } catch(e){}
// Una hoja de cuentas buena tiene filas con pais y datos. Si Google no contesto (o devolvio una pagina de
// error), se usa la ultima copia buena: la fecha de hoy y la rotacion se calculan aqui con el dia de hoy,
// asi que una copia guardada nunca le da al cliente el dia equivocado.
const cuentasBuenas = t => { try { return parseCSV(String(t || '')).slice(1).some(r => (r[0]||'').trim() && (r[3]||'').trim()); } catch(e){ return false; } };
if (cuentasBuenas(cuentasCsv)){
  if (memoria.csvCuentas !== cuentasCsv) memoria.csvCuentas = cuentasCsv;
  if (!memoria.csvCuentasTs || Date.now() - memoria.csvCuentasTs > 60000) memoria.csvCuentasTs = Date.now();
} else if (copiaVigente(memoria.csvCuentas, memoria.csvCuentasTs, HORAS_RESPALDO_CUENTAS) && cuentasBuenas(memoria.csvCuentas)){
  cuentasCsv = String(memoria.csvCuentas); respaldo.cuentas = true;
}
const cuentasTodas = [];
const cuentasEnNo = [];   // las que estan en NO: solo para poder decirlo en avisos, nunca se entregan
const cuentasPropiasTexto = [];
if (cuentasCsv) {
  const filasC = parseCSV(cuentasCsv);
  // Encabezado: Pais, Metodo, Disponible, Datos, Notas [, Tipo]. El ORDEN de filas = orden de rotacion.
  const normH = s => String(s||'').toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g,'').trim();
  const headC = (filasC[0]||[]).map(normH);
  // Soporta 1 columna "Tipo" (DETAL / MAYOR / AMBOS) o 2 columnas "Detal" y "Mayor" (si/no).
  const iTipo = headC.findIndex(h => h.indexOf('TIPO') !== -1 || h.indexOf('TARIFA') !== -1);
  const iDetal = headC.findIndex(h => h === 'DETAL');
  const iMayor = headC.findIndex(h => h === 'MAYOR');
  for (let i=1; i<filasC.length; i++) {
    const row = filasC[i];
    const pais = (row[0]||'').trim();
    const datos = (row[3]||'').trim();
    if (!pais || !datos) continue;
    cuentasPropiasTexto.push(datos); // todas nuestras cuentas (activas o no) para nunca confundirlas con destino
    if (!/^s/i.test((row[2]||'').trim())) { cuentasEnNo.push({ Pais: pais, Metodo: (row[1]||'').trim(), Datos: datos }); continue; } // solo Disponible = Si
    // A que tarifa aplica esta cuenta. Por defecto (columna ausente o vacia) sirve para AMBAS.
    let esDetal = true, esMayor = true;
    if (iTipo !== -1) {
      const t = normH(row[iTipo]);
      if (t.indexOf('DETAL') !== -1 && t.indexOf('MAYOR') === -1) esMayor = false;
      else if (t.indexOf('MAYOR') !== -1 && t.indexOf('DETAL') === -1) esDetal = false;
    } else if (iDetal !== -1 || iMayor !== -1) {
      if (iDetal !== -1) esDetal = /^s/i.test(String(row[iDetal]||'').trim());
      if (iMayor !== -1) esMayor = /^s/i.test(String(row[iMayor]||'').trim());
      if (!esDetal && !esMayor) { esDetal = true; esMayor = true; } // fila sin marcar -> ambas
    }
    if (modo === 'mayor' ? !esMayor : !esDetal) continue; // no aplica a este cliente
    cuentasTodas.push({ Pais: pais, Metodo: (row[1]||'').trim(), Datos: datos });
  }
}
// Agrupar SOLO por PAIS (no por banco): UNA sola cuenta por pais por dia,
// sin importar cuantos bancos haya en la hoja para ese pais. Al dia siguiente
// rota a otra cuenta del mismo pais (puede ser de otro banco). Misma cuenta
// para TODOS los clientes de ese dia (el indice depende de la fecha, no del cliente).
const normTxt = s => String(s||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim();
const porPais = {};
for (const c of cuentasTodas) {
  const k = normTxt(c.Pais);
  (porPais[k] = porPais[k] || []).push(c);
}
// Indice del dia segun hora de Ecuador (UTC-5): cambia a la medianoche de Ecuador
const diaIndex = Math.floor((Date.now() - 5*3600000) / 86400000);

// ===== REGLA DE FIN DE SEMANA PARA ECUADOR =====
// Viernes, sabado y domingo solo se entregan cuentas de Banco de Guayaquil o Banco Pichincha
// (son los que mueven el dinero el fin de semana). Ademas el DOMINGO se repite exactamente la
// misma cuenta que se dio el sabado, por eso usa el indice del dia anterior.
const BANCOS_FINDE_EC = ['guayaquil','pichincha'];
const diaSemanaEc = new Date(Date.now() - 5*3600000).getUTCDay();   // 0=domingo ... 5=viernes, 6=sabado
const esFindeEc = (diaSemanaEc === 5 || diaSemanaEc === 6 || diaSemanaEc === 0);
// REPARTO PAREJO (pedido de Kelvin, 19/12). Antes el turno era el numero del dia, y como el fin de semana se
// filtra, en 8 semanas a unas cuentas les tocaban 8 dias y a otras ninguno. Ahora cada grupo lleva su
// propio turno seguido, en el orden de la hoja, sin saltarse ninguna:
//   - lunes a jueves (4 turnos por semana): las cuentas que NO son de Banco Pichincha ni Banco Guayaquil;
//   - viernes y sabado (2 turnos por semana; el domingo repite el sabado): solo Banco Pichincha y Banco Guayaquil.
// La MUTUALISTA Pichincha es otra entidad: no entra el fin de semana (va con las de lunes a jueves).
// Arranca el lunes 21/12 para no cambiar la cuenta a mitad del fin de semana del 19-20/12.
const REPARTO_PAREJO_DESDE = Math.floor(Date.UTC(2026, 11, 21) / 86400000);
const repartoParejo = diaIndex >= REPARTO_PAREJO_DESDE;
const semanaEc = Math.floor((diaIndex + 3) / 7);   // semanas que empiezan el lunes (el dia 0 de 1970 fue jueves)
const esBancoFindeEc = c => {
  const m = normTxt(c.Metodo);
  if (repartoParejo && m.indexOf('mutualista') !== -1) return false;
  return BANCOS_FINDE_EC.some(b => m.indexOf(b) !== -1);
};

// ===== EL ORDEN NO SE SALTA NINGUNA (Kelvin, 29/12; turno_cuentas_jk.js) =====
// Si un dia se repite la de ayer, al dia siguiente toca la que tocaba ese dia: el turno se atrasa uno. Si una tuvo X y se uso la que
// seguia, al otro dia va la que viene despues de la usada. Lunes a jueves va aparte de viernes y sabado; el domingo repite la que se
// USO el sabado. Solo cuentan los dias ANTERIORES. Un dia CERRADO tampoco gasta turno. Si Redis falla o viene dañado, el turno normal.
__CIERRES_JK__
const idCuentaJK = c => { const m = String(c.Datos || '').match(/\d[\d\s-]{4,}\d/); return normTxt(c.Metodo) + '|' + (m ? m[0].replace(/\D/g, '') : normTxt(c.Datos).slice(0, 80)); };
const diaHoyJK = new Date(Date.now() - 5*3600000).toISOString().slice(0, 10), diaAyerJK = new Date(Date.now() - 29*3600000).toISOString().slice(0, 10);
let turnoJK = {}, turnoEcJK = null;   // turnoEcJK = la que toca hoy por el turno, antes de lo que haya dicho el equipo
try { const t0 = $('Redis Leer Turno Cuentas').first().json.turno, t1 = typeof t0 === 'string' ? JSON.parse(t0) : t0; if (t1 && typeof t1 === 'object') turnoJK = t1; } catch(e){}
const corrJK = Object.assign({ '2026-12-29': 1 }, turnoJK.corr);   // el 29/12 se repitio la del 28, antes de que esto existiera
const atrasoJK = (dias, antesDe) => Object.keys(corrJK).concat(CIERRES_JK).filter((d, i, a) => a.indexOf(d) === i && /^\d{4}-\d\d-\d\d$/.test(d) && d < antesDe && dias.indexOf(new Date(d + 'T12:00:00Z').getUTCDay()) !== -1)
  .reduce((s, d) => { const u = usoTurnoJK(d), c = u ? corrJK[u] : 1; return s + (Number.isInteger(c) && Math.abs(c) < 100 ? c : 0); }, 0);

const cuentas = [];
const avisosCuentas = [];
for (const k in porPais) {
  let arr = porPais[k];
  let idxDia = diaIndex;

  // La regla de fin de semana (solo Guayaquil/Pichincha) aplica SOLO al MAYOR; en DETAL siempre van las mismas cuentas de Detal.
  if (k === 'ecuador' && !esFindeEc && modo === 'mayor' && repartoParejo) {
    const entreSemana = arr.filter(c => !esBancoFindeEc(c));
    if (entreSemana.length) arr = entreSemana;      // si todas fueran de Pichincha/Guayaquil, rotan todas
    idxDia = semanaEc * 4 + (diaSemanaEc - 1) - atrasoJK([1, 2, 3, 4], diaHoyJK);       // lunes..jueves = turnos seguidos
  }
  if (k === 'ecuador' && esFindeEc && modo === 'mayor') {
    arr = arr.filter(esBancoFindeEc);
    if (repartoParejo) {
      const turno = semanaEc * 2 + (diaSemanaEc === 5 ? 0 : 1) - atrasoJK([5, 6], diaSemanaEc === 0 ? diaAyerJK : diaHoyJK);   // viernes = un turno; sabado y domingo = el siguiente
      // Con un numero PAR de cuentas, las mismas caerian siempre en viernes (1 dia) y las otras en sabado+domingo
      // (2 dias): cada vuelta completa se corre una posicion para que se alternen.
      idxDia = (arr.length && arr.length % 2 === 0) ? turno + Math.floor(turno / arr.length) : turno;
    }
    else if (diaSemanaEc === 0) idxDia = diaIndex - 1;   // domingo = la misma del sabado
    if (!arr.length) {
      // Sin cuentas de esos bancos NO se entrega ninguna de Ecuador: dar una de otro banco en
      // fin de semana haria que el dinero no llegue. El bot responde que un asesor la pasa.
      avisosCuentas.push('Ecuador fin de semana: no hay ninguna cuenta de Guayaquil ni Pichincha marcada Disponible=si');
      continue;
    }
  }

  let idx = ((idxDia % arr.length) + arr.length) % arr.length; // ciclico 0,1,2,...
  if (k === 'ecuador' && modo === 'mayor' && repartoParejo && diaSemanaEc === 0 && !cerradoJK(diaAyerJK)) {   // domingo = la que se uso el sabado
    const delSabado = arr.findIndex(c => idCuentaJK(c) === (turnoJK.fijas || {})[diaAyerJK]);
    if (delSabado !== -1) idx = delSabado;
  }
  if (k === 'ecuador') turnoEcJK = arr[idx];
  cuentas.push(arr[idx]);
}

// ===== LA CUENTA QUE EL EQUIPO DIJO PARA HOY (Kelvin, 22/12) =====
// "hoy pasa la internacional de Dario", escrito en el grupo de avisos (cuenta_hoy_jk.js), queda en Redis (monedasJK) y ese dia le
// gana al turno, tambien en fin de semana. Solo en el MAYOR, solo ese dia y solo si la cuenta sigue en SI en la hoja; si no, el turno.
if (modo === 'mayor') {
  let dichas = {};
  try {
    const crudoC = $('Redis Leer Monedas').first().json.monedas, vC = typeof crudoC === 'string' ? JSON.parse(crudoC) : crudoC;
    if (vC && vC.cuentas && vC.dia === new Date(Date.now() - 5*3600000).toISOString().slice(0, 10)) dichas = vC.cuentas;
  } catch(e){}
  for (const k in dichas) {
    const fija = (porPais[k] || []).find(c => idCuentaJK(c) === (dichas[k] || {}).id);
    if (!fija) continue;
    const donde = cuentas.findIndex(c => normTxt(c.Pais) === k);
    if (donde === -1) cuentas.push(fija); else cuentas[donde] = fija;
    if (k === 'ecuador') avisosCuentas.length = 0;   // el unico aviso es "no hay cuenta de Ecuador para el fin de semana"
  }
}

// ===== FECHA DE HOY EN LA CUENTA =====
// La cuenta cambia todos los dias, asi que al cliente hay que decirle que la que
// recibe es la de HOY. La fecha NO se guarda en la hoja (quedaria congelada y
// manana el cliente veria la de ayer): se agrega aqui, al momento de enviarla.
// Se usa la misma hora de Ecuador (UTC-5) que decide cual cuenta toca, para que
// la fecha y la rotacion nunca se contradigan.
const DIAS_SEM = ['domingo','lunes','martes','miércoles','jueves','viernes','sábado'];
const MESES_ES = ['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
const hoyEc = new Date(Date.now() - 5*3600000);
const fechaHoy = DIAS_SEM[hoyEc.getUTCDay()] + ' ' + hoyEc.getUTCDate() + ' de ' + MESES_ES[hoyEc.getUTCMonth()];
const selloFecha = '_Válida solo hoy, ' + fechaHoy + '_';

for (const c of cuentas) {
  const texto = String(c.Datos || '').trim();
  if (!texto) continue;
  const renglones = texto.split('\n');
  if (/^\*CUENTA AUTORIZADA/i.test(renglones[0].trim())) {
    // Formato nuevo (lo arma el bot de Cuentas): la fecha va debajo del titulo.
    renglones.splice(1, 0, selloFecha);
    c.Datos = renglones.join('\n');
  } else {
    // Filas viejas, guardadas con otro formato: se le antepone el encabezado.
    c.Datos = '*CUENTA AUTORIZADA*\n' + selloFecha + '\n\n' + texto;
  }
}

// ===== PERFIL DEL CLIENTE (historial de transacciones en Supabase) =====
// Lee las operaciones previas del cliente (nodo "Consultar Cliente") y arma un contexto corto
// para que el bot atienda mejor (saludar por nombre, saber a que pais suele enviar).
let clienteContexto = '';
let nombreCliente = '';
try {
  // 1) El nombre que Kelvin le cargo a mano en Supabase (clientes_bot_detal).
  //    Le gana al del historial: ese lo escribio el, sabe como se llama el cliente.
  //    Viene pegado al mensaje por el nodo "Solo Estos Numeros".
  let nombre = '';
  try { nombre = String($('Cuando lo Llama el Bot').first().json.nombreCargado || '').trim(); } catch(e){}

  // 2) El historial de operaciones. De aca sale el nombre si no estaba cargado, y
  //    ademas el pais al que suele enviar.
  const ops = $('Consultar Cliente').all().map(i => i.json).filter(o => o && (o.pais_destino || o.nombre_cliente));
  if (!nombre && ops.length) nombre = ((ops[0].nombre_cliente || '') + ' ' + (ops[0].apellido_cliente || '')).trim();
  nombreCliente = nombre;

  let recurrente = '';
  const partes = [];
  if (nombre) partes.push('se llama ' + nombre);
  if (ops.length) {
    const freq = {};
    ops.forEach(o => { const p = o.pais_destino; if (p) freq[p] = (freq[p] || 0) + 1; });
    recurrente = Object.keys(freq).sort((a,b) => freq[b] - freq[a])[0] || '';
    partes.push('ya es cliente (tiene operaciones previas con nosotros)');
    if (recurrente) partes.push('suele enviar a ' + recurrente);
  }
  if (partes.length) {
    let txt = 'Este cliente ' + partes.join(', ') + '.';
    // Aqui NO se le pide que lo salude por su nombre: eso lo decide "Revisar Operacion", que
    // deja usar el nombre una sola vez cada 24 h (repetirlo en cada mensaje suena a bot).
    if (recurrente) txt += ' Su destino habitual es solo contexto: no lo asumas; si no dice a donde envia, preguntale.';
    txt += ' No menciones montos ni datos viejos salvo que el cliente pregunte.';
    clienteContexto = txt;
  }
} catch(e){}

// ===== COMO ESTA HOY CADA PAIS (Kelvin, 23/12: "igual que el mayor") =====
// Lo que el equipo anota en el grupo de ordenes ("Si hay Chile solo envío", "no hay bs"): disponibilidad_jk.js. Si Redis falla o nadie ha dicho
// nada, todo sigue como siempre. La cuenta de un pais del que hoy NO se recibe no se le pasa a la IA (cuentasIA).
__DISPONIBILIDAD__
let monedasHoy = {};
try { monedasHoy = monedasDeHoy($('Redis Leer Monedas').first().json.monedas, Date.now(), 'detal'); } catch(e){}
// + la columna "País activo" de la hoja (23/12): lo fijo, hasta que Kelvin lo cambie. Un "No" ahi manda sobre lo dicho en el grupo.
monedasHoy = conHojaJK(monedasHoy, paises);
const noSeRecibe = pais => ['envio', 'cerrado'].indexOf(estadoPaisJK(monedasHoy, pais)) !== -1;
__ESPERA_MONEDA__
__EFECTIVO_CIUDAD__
__SI_HAY__
const siHayHoy = siHayHoyJK(lista, monedasHoy);
const efectivoHoy = paises.filter(esEfectivoJK).map(p => ({ nombre: p.nombre, ciudades: p.ciudades || '', activo: p.activo || '' }));
const sinEfectivoEn = efectivoApagado ? [] : efectivoHoy.filter(apagadaJK).map(lugarDeFilaJK);
const monedasHoyTexto = [textoMonedasIA(monedasHoy), efectivoApagado ? '- EFECTIVO (dolares) EN VENEZUELA: NO DISPONIBLE POR AHORA. NO cotices: responde "Por ahora no estamos entregando efectivo en Venezuela 🙏". Los bolivares van aparte.' : sinEfectivoEn.length ? '- EFECTIVO (dolares) EN VENEZUELA, POR CIUDAD: hoy NO HAY en ' + sinEfectivoEn.join('; ') + '. Si lo quiere en una de esas, NO cotices: responde "En este momento no tenemos efectivo en <esa ciudad> 🙏". En las demas ciudades de la lista, atiende normal. Si pregunta si hay efectivo y no dijo la ciudad, preguntale en que ciudad lo recibe. Los bolivares van aparte.' : '', textoSiHayIA(siHayHoy)].filter(Boolean).join('\n');
const sinMonedaHoy = sinMonedaHoyJK(monedasHoy, nombreMonedaJK);      // (31/12) lo que hoy no se puede enviar: lo usa "Revisar Operacion"
const cuentasIA = cuentas.filter(c => !noSeRecibe(c.Pais));
// Para la calculadora: { 'Chile': 'envio', ... }, con el dia (lo de ayer no vale).
try {
  const estados = {};
  for (const p of paises){ if (esEfectivoJK(p)) continue;      // va por ciudad y varias filas se llaman igual: la calculadora mira la suya (p.activo)
    const e = estadoPaisJK(monedasHoy, p.nombre); if (e) estados[p.nombre] = e; }
  $getWorkflowStaticData('global').estadosHoy = { dia: diaIndex, estados };
} catch(e){}

// ===== PAIS POR EL PREFIJO DEL NUMERO (solo como valor por defecto) =====
// 27 de 34 clientes son de Ecuador (+593). Si el cliente pide "la cuenta" sin decir desde donde
// deposita, se le da la del pais de su numero Y se le dice cual es, para que corrija si no es asi.
// Lo que diga el cliente manda: puede depositar otra persona desde otro pais. El DESTINO (a donde
// envia) nunca se saca del numero.
const PREFIJOS = [['593', 'Ecuador'], ['57', 'Colombia'], ['58', 'Venezuela'], ['51', 'Perú'], ['1', 'Estados Unidos (Zelle)']];
let paisPorPrefijo = '', prefijo = '';
if (/@s\.whatsapp\.net$/.test(String(jid))) {
  for (const par of PREFIJOS) {
    // +1 son 11 digitos (1 + 10). Asi un numero raro que empiece por 1 no se toma por EE.UU.
    if (senderDigits.indexOf(par[0]) === 0 && (par[0] !== '1' || senderDigits.length === 11)) { prefijo = par[0]; paisPorPrefijo = par[1]; break; }
  }
}
if (paisPorPrefijo) {
  const clavePref = normTxt(paisPorPrefijo);
  const tieneCuentaPref = cuentasIA.some(c => {
    const cp = normTxt(c.Pais) + ' ' + normTxt(c.Metodo);
    if (prefijo === '1') return cp.indexOf('zelle') !== -1 || cp.indexOf('estados unidos') !== -1 || cp.indexOf('eeuu') !== -1;
    return cp.indexOf(clavePref) !== -1;
  });
  if (tieneCuentaPref) {
    clienteContexto = (clienteContexto ? clienteContexto + ' ' : '')
      + 'Su numero es de ' + paisPorPrefijo + ' (+' + prefijo + '). Si pide la cuenta para depositar y NO dijo desde que pais deposita, '
      + 'dale la de ' + paisPorPrefijo + ' y dilo claro en la misma respuesta (ej. "Te paso la cuenta de ' + paisPorPrefijo + ' 👇"), '
      + 'para que corrija si no es asi. Si dice que deposita desde otro pais, o que deposita otra persona desde otro pais, '
      + 'usa la cuenta de ESE pais. El pais DESTINO (a donde envia) NUNCA lo asumas por su numero.';
  } else if (noSeRecibe(paisPorPrefijo)) {
    clienteContexto = (clienteContexto ? clienteContexto + ' ' : '')
      + 'Su numero es de ' + paisPorPrefijo + ' (+' + prefijo + '), pero HOY NO RECIBIMOS desde ' + paisPorPrefijo + ' (mira COMO ESTAN HOY ESTOS PAISES). '
      + 'Si pide la cuenta sin decir desde donde deposita, preguntale desde que otro pais puede enviar.';
  } else {
    clienteContexto = (clienteContexto ? clienteContexto + ' ' : '')
      + 'Su numero es de ' + paisPorPrefijo + ' (+' + prefijo + '), pero HOY NO HAY cuenta de ' + paisPorPrefijo + ' en CUENTAS DEL DIA. '
      + 'Si pide cuenta de ' + paisPorPrefijo + ' (o insiste "pasalo"), NO le pases Binance ni otro pais: dile solo que un asesor se la pasa en un momento.';
  }
}

// RED DE SEGURIDAD de la memoria del chat. El nodo "Memoria de Chat" trae su propia llave
// configurada, pero n8n lo ha guardado VACIO dos veces (18/11 y 20/11): vuelve a su configuracion
// por defecto, que lee justo este campo (sessionId) de lo que le llega al agente. Sin el campo,
// el bot fallaba con "No session ID found" con TODOS los clientes y nadie se enteraba.
// Con el campo, si el nodo se vuelve a vaciar el bot sigue funcionando (con una memoria mas corta).
let sessionId = '';
try { sessionId = String($('Cuando lo Llama el Bot').first().json.body.data.key.remoteJid || ''); } catch(e){}

return [{ json: { lista, modo, esMayorista, appUrl:APP_URL, hayEfectivoVe, evUbicaciones, totalPaises: paises.length, cuentas, cuentasIA, sinMonedaHoy, siHayHoy, efectivoHoy, monedasHoyTexto, cuentasPropiasTexto, hayCuentas: cuentas.length>0, diaIndex, diaSemanaEc, avisosCuentas, clienteContexto, nombreCliente, paisPorPrefijo, sessionId, respaldo, error: paises.length? null : 'Lista vacia' } }];
'@
    }
    type = 'n8n-nodes-base.code'
    typeVersion = 2
    position = @(
      ,1860
      ,128
    )
    id = '6ac06fc7-1afb-49ab-893c-e2f2b5f8b995'
    name = 'Code in JavaScript'
  }
  ,[ordered]@{
    parameters = [ordered]@{
      operation = 'get'
      key = '={{ ''op:'' + $(''Cuando lo Llama el Bot'').first().json.jid }}'
      keyType = 'string'
      propertyName = 'operacion'
      options = @{}
    }
    type = 'n8n-nodes-base.redis'
    typeVersion = 1
    position = @(
      ,1280
      ,48
    )
    id = 'a1b2c3d4-0001-4e00-9a00-operacion0001'
    name = 'Redis Leer Operacion'
    credentials = [ordered]@{
      redis = [ordered]@{
        id = 'SKkvpS5A65SOcmJs'
        name = 'Redis memoria para Cambios JK'
      }
    }
    onError = 'continueRegularOutput'
    alwaysOutputData = $true
  }
  ,[ordered]@{
    parameters = [ordered]@{
      operation = 'get'
      key = '={{ ''preg:'' + $(''Cuando lo Llama el Bot'').first().json.jid }}'
      keyType = 'string'
      propertyName = 'pregunta'
      options = @{}
    }
    type = 'n8n-nodes-base.redis'
    typeVersion = 1
    position = @(
      ,1456
      ,48
    )
    id = 'a1b2c3d4-0004-4e00-9a00-cierres00004'
    name = 'Redis Leer Pregunta'
    credentials = [ordered]@{
      redis = [ordered]@{
        id = 'SKkvpS5A65SOcmJs'
        name = 'Redis memoria para Cambios JK'
      }
    }
    onError = 'continueRegularOutput'
    alwaysOutputData = $true
  }
  ,[ordered]@{
    parameters = [ordered]@{
      tableId = 'transacciones_detal_por_whatsapp'
      limit = 20
      filterString = '={{ ''whatsapp=eq.'' + $(''Cuando lo Llama el Bot'').first().json.jid.split(''@'')[0].replace(/\D/g,'''') + ''&order=creado.desc'' }}'
      resource = 'row'
      filterType = 'string'
      operation = 'getAll'
      returnAll = $false
    }
    id = 'a1b2c3d4-0008-4e00-9a00-registro00008'
    name = 'Consultar Operaciones WhatsApp'
    type = 'n8n-nodes-base.supabase'
    typeVersion = 1
    position = @(
      ,1632
      ,48
    )
    onError = 'continueRegularOutput'
    alwaysOutputData = $true
    credentials = [ordered]@{
      supabaseApi = [ordered]@{
        id = 'JCvvp9JkZ15OpA9E'
        name = 'Supabase Cambios JK'
      }
    }
  }
  ,[ordered]@{
    parameters = [ordered]@{
      jsCode = @'
// ===== LA OPERACION DEL CLIENTE: CAPTURA + CUENTA, EN EL ORDEN EN QUE LLEGUEN =====
// Antes el bot solo juntaba lo que llegaba dentro de su espera (30 s, o 60 s si llegaba una
// captura). El 20/11 una clienta mando la cuenta y 14 minutos despues dos capturas del mismo
// Zelle: el bot le contesto dos veces "Listo, recibido!" y NO paso nada al grupo.
//
// Ahora el bot RECUERDA, por cliente, lo que le falta (en Redis, clave 'op:<chat>'):
//   - llega la cuenta sola       -> la guarda y le pide la captura
//   - llega la captura sola      -> la guarda y le pide la cuenta
//   - llega lo que faltaba       -> junta las dos y "Detectar Aprobacion" las pasa al grupo
//   - llega una captura repetida -> NO la vuelve a pasar y le avisa al cliente
//
// Este nodo no manda nada: decide. Al agente le deja una nota con lo que tiene que contestar
// (asi lo que se le dice al cliente y lo que se pasa al grupo no se pueden contradecir), y a
// "Detectar Aprobacion" el texto con la captura y la cuenta ya juntas.
const MINUTOS_PENDIENTE = 720;
const MINUTOS_MISMO_DEPOSITO = 15;
const HORAS_RECORDAR = 48;
const MINUTOS_ENTRE_STICKERS = 10;
const HORAS_ENTRE_NOMBRES = 24;
const DIAS_ULTIMA_OPERACION = 7;
const MARGEN_CUADRE = 0;
const HORAS_CORREGIR = 12;
const ahora = Date.now();
__HORARIO_JK__
__FRASE_VOUCHER__
__ESPERA_MONEDA__
__EFECTIVO_CIUDAD__
const hor = horarioDe(ahora);

let base = {};
try { base = $('Code in JavaScript').first().json || {}; } catch(e){}
let mensajes = [];
try { mensajes = $('Cuando lo Llama el Bot').first().json.mensajes || []; } catch(e){}
if (!Array.isArray(mensajes)) mensajes = [];

// Lo que ya se sabia de este cliente.
let op = {};
try {
  const raw = $('Redis Leer Operacion').first().json.operacion;
  if (raw) op = (typeof raw === 'string') ? JSON.parse(raw) : raw;
} catch(e){ op = {}; }
if (!op || typeof op !== 'object') op = {};
// Lo pendiente vale MINUTOS_PENDIENTE. Si llego fuera de horario, vale hasta MINUTOS_PENDIENTE
// despues de abrir (una captura de las 11 pm espera la cuenta hasta las 11 am). Se guarda en 'hasta'.
// (30/12) Lo que el cliente BORRO no se usa: ni lo que acaba de mandar ni la cuenta que estaba guardada. De la foto de un deposito solo se
// quita lo que escribio con ella.
const borrados = new Set();
try {
  const ids = $('Ids por Revisar').all().map(i => i.json.idRevisar);
  $('Redis Leer Borrados').all().forEach((it, i) => { if (it.json && it.json.borrado && ids[i]) borrados.add(ids[i]); });
} catch(e){}
const sinBorrar = l => (Array.isArray(l) ? l : []).filter(m => !(m && m.id && borrados.has(m.id)));
if (borrados.size) mensajes = mensajes.map(m => {
  if (!m || !borrados.has(m.id)) return m;
  const foto = String(m.texto || '').match(/\[El cliente envio un COMPROBANTE[^\]]*\]/i);
  return foto ? Object.assign({}, m, { texto: foto[0] }) : null;
}).filter(Boolean);
const vigente = x => !!x && typeof x.ts === 'number'
  && ((typeof x.hasta === 'number') ? ahora <= x.hasta : (ahora - x.ts) <= MINUTOS_PENDIENTE * 60000);
function venceEn(ts){
  const h = horarioDe(ts), base = ts + MINUTOS_PENDIENTE * 60000;
  return h.abierto ? base : Math.max(base, h.proximaApertura + MINUTOS_PENDIENTE * 60000);
}
let cuentaGuardada = (op.cuenta && vigente(op.cuenta) && Array.isArray(op.cuenta.mensajes)) ? sinBorrar(op.cuenta.mensajes) : [];
const capturasGuardadas = Array.isArray(op.capturas) ? op.capturas.filter(vigente) : [];
const hechos = Array.isArray(op.hechos) ? op.hechos.filter(h => h && (ahora - (h.ts || 0)) <= HORAS_RECORDAR * 3600000) : [];

// ---------- las operaciones ya registradas en Supabase (tabla transacciones_detal_por_whatsapp) ----------
// Las ultimas de este cliente, la mas reciente primero. Sirven para reconocer una captura repetida
// aunque sea de hace semanas (Redis solo recuerda 48 h), para "la misma cuenta de siempre" y para
// contestar "¿ya llego?". Si Supabase no responde, todo sigue como antes.
let historial = [];
try { historial = $('Consultar Operaciones WhatsApp').all().map(i => i.json).filter(r => r && r.id && !r.error); } catch(e){ historial = []; }
historial.sort((a, b) => (Date.parse(b.creado) || 0) - (Date.parse(a.creado) || 0));
const listaDe = v => { if (Array.isArray(v)) return v; try { const x = JSON.parse(v); return Array.isArray(x) ? x : []; } catch(e){ return []; } };

// ---------- que es una cuenta (lo mismo que usa "Detectar Aprobacion") ----------
const cuentaPatterns = ['bancolombia', 'nequi', 'pago movil', 'banco', 'cuenta', 'numero de cuenta', 'titular', 'cedula', 'cc ', ' ci ', 'swift', 'interbank', 'binance', 'zelle'];
const NOMBRES_CUENTA = ['banesco', 'mercantil', 'provincial', 'bdv', 'bicentenario', 'bancamiga', 'bnc', 'exterior',
                        'pichincha', 'guayaquil', 'produbanco', 'pacifico', 'bolivariano', 'davivienda', 'daviplata',
                        'plin', 'yape', 'paypal', 'usdt', 'trc20', 'erc20', 'bep20', 'wallet', 'billetera', 'iban'];
function pareceCuenta(texto){
  const bajo = ' ' + String(texto || '').toLowerCase() + ' ';
  if (cuentaPatterns.some(p => bajo.indexOf(p) !== -1)) return true;
  if (NOMBRES_CUENTA.some(p => new RegExp('(^|[^a-z0-9])' + p + '([^a-z0-9]|$)').test(bajo))) return true;
  if (/[0-9]{10,}/.test(bajo.replace(/([0-9])[ .-](?=[0-9])/g, '$1'))) return true;
  if (/[^ @]+@[^ @]+\.[a-z]{2,}/.test(bajo)) return true;
  return false;
}

// DATOS FIRMES: un numero largo, un correo o una direccion de billetera. Es lo unico que basta,
// SIN captura de por medio, para tomar un texto como la cuenta destino del cliente. Las palabras
// ("banco", "cuenta", "cedula") no alcanzan solas: "me pasas la cuenta para depositar?" es una
// pregunta, no una cuenta, y no puede dispararle al agente una nota falsa de "ya paso su cuenta".
function datosFirmes(texto){
  const t = String(texto || '');
  const bajo = ' ' + t.toLowerCase() + ' ';
  if (/[0-9]{10,}/.test(bajo.replace(/([0-9])[ .-](?=[0-9])/g, '$1'))) return true;
  if (/[^ @]+@[^ @]+\.[a-z]{2,}/.test(bajo)) return true;
  return /(^|\s)[A-Za-z0-9]{26,}(\s|$)/.test(t);
}
function tieneDatosDeCuenta(t){
  const s = String(t || '');
  if (/CUENTA bancaria/i.test(s)) return true;
  if (datosFirmes(s)) return true;
  // Cuentas de bancos ecuatorianos pueden tener 8-9 digitos (ej. Guayaquil 38931682), nunca una cedula sola de Venezuela.
  const sinCed = s.replace(/(c\.?\s?i\b\.?|c\.?\s?c\b\.?|c[eé]d(ula)?\b\.?|rif\b|dni\b|pasaporte|\b[ve]-)\s*:?\s*[0-9][0-9 .\-]*/gi, ' ');
  if (/(guayaquil|pichincha|produbanco|pac[ií]fico|bolivariano|internacional|austro|machala|banco (?:de )?loja)/i.test(s) && /[0-9]{8,}/.test(sinCed.replace(/([0-9])[ .-](?=[0-9])/g, '$1'))) return true;
  return false;
}

// Las notas que escribe el bot no son del cliente. Con las citas hay que fijarse: si el cliente
// cita el mensaje donde el bot le mando NUESTRA cuenta del dia (o cualquier mensaje sin datos),
// eso no es su cuenta destino y se quita. Pero si cita SU PROPIO mensaje con sus datos y agrega
// lo que faltaba (paso el 20/11: cito "cedula / telefono / 0102 / 10$" y escribio "Banco
// Venezuela / Titular ..."), lo citado SI es parte de su cuenta y se conserva.
function esConsultaCita(s){
  const x = String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
  if (!x) return true;
  if (/[?¿]/.test(x)) return true;
  if (/\b(disponible|activa|activo|sirve|vigente|puedo|pueden|reciben|aceptan|tienes|tienen|hay|todavia|aun|este\s+es|esa\s+es|ese\s+es|a\s+esta|a\s+este|a\s+esa|a\s+ese)\b/.test(x)) return true;
  return false;
}
function textoDelCliente(t){
  const s = String(t || '')
    .replace(/\[El cliente envio un COMPROBANTE[^\]]*\]/gi, '')
    .replace(/\[El cliente envio una imagen que no parece[^\]]*\]/gi, '');
  const sinCitas = s.replace(/\[el cliente respondio citando[^\]]*\]/gi, '').trim();
  const aportaDatos = !esConsultaCita(sinCitas) && (pareceCuenta(sinCitas) || /\$\s*[0-9]|[0-9]\s*\$|\b(usd|bs|bolivares|pesos|cop|soles|titular|banco|cuenta|cedula|ci|pago\s*movil|vip)\b/i.test(sinCitas));
  return s
    .replace(/\[el cliente respondio citando[^"\]]*"([^\]]*)"\]/gi, (todo, citado) => {
      if (!aportaDatos) return '';
      const d = datosDe(citado);
      return (d.length && !d.every(x => NUESTROS.has(x))) ? citado : '';
    })
    .replace(/\[el cliente respondio citando[^\]]*\]/gi, '')
    .trim();
}

// Si lo que escribio son NUESTRAS cuentas (de toda la hoja, activas o no), no es su cuenta
// destino. Pasa cuando el cliente escribe "ya deposite en la 2200000301" o cita un Zelle nuestro.
function datosDe(t){
  const s = String(t || '').toLowerCase();
  const nums = s.replace(/([0-9])[ .-](?=[0-9])/g, '$1').match(/[0-9]{8,}/g) || [];
  const correos = s.match(/[^ @\n]+@[^ @\n]+\.[a-z]{2,}/g) || [];
  return nums.concat(correos);
}
const textosCuentasPropias = (Array.isArray(base.cuentas) ? base.cuentas.map(c => (c && c.Datos) || '') : [])
  .concat(Array.isArray(base.cuentasPropiasTexto) ? base.cuentasPropiasTexto : []);
const NUESTROS = new Set(datosDe(textosCuentasPropias.join('\n')));
function esCuentaNuestra(t){
  const d = datosDe(t);
  return d.length > 0 && d.every(x => NUESTROS.has(x));
}
// Descarta entradas viejas guardadas sin datos reales de cuenta (ej. charla como "ya te paso la otra cuenta").
cuentaGuardada = cuentaGuardada.filter(m => tieneDatosDeCuenta(textoDelCliente(String((m && m.texto) || ''))));

// ---------- capturas: monto, referencia y huella, para reconocer las repetidas ----------
// La huella es hexadecimal y trae numeros: hay que quitarla antes de buscar el monto o la
// referencia, o "Referencia: no visible Huella: aaaa1111..." se leia como referencia 1111.
function sinHuella(t){ return String(t || '').replace(/huella:\s*[0-9a-f]+/gi, ''); }
function numero(s){
  s = String(s || '').replace(/[.,]+$/, '');
  const ult = Math.max(s.lastIndexOf('.'), s.lastIndexOf(','));
  if (ult === -1) return parseFloat(s);
  const dec = s.slice(ult + 1);
  if (dec.length === 3) return parseFloat(s.replace(/[.,]/g, ''));   // 1.500 = mil quinientos
  return parseFloat(s.slice(0, ult).replace(/[.,]/g, '') + '.' + dec);
}
function montoDe(t){
  // Con la etiqueta "Monto:"; si la IA no la puso, el primer monto con "$" o "USD" ("$30,00", caso del 21/11).
  const x = sinHuella(t);
  const m = x.match(/monto[^0-9]{0,15}([0-9][0-9.,]*)/i)
         || x.match(/(?:\$|usd|us\$)[ \t]*([0-9][0-9.,]*)/i)
         || x.match(/([0-9][0-9.,]*)[ \t]*(?:\$|usd|d[oó]lares)/i);
  if (!m) return null;
  const v = numero(m[1]);
  return isNaN(v) ? null : v;
}
function refDe(t){
  const m = sinHuella(t).match(/(referencia|ref\.?|transacci[oó]n|documento|comprobante|confirmaci[oó]n|operaci[oó]n|n[uú]mero|nro\.?)[^0-9\]]{0,25}([0-9]{4,})/i);
  return m ? m[2] : '';
}
function huellaDe(t){
  const m = String(t).match(/huella:\s*([0-9a-f]{8,})/i);
  return m ? m[1].toLowerCase() : '';
}
// Un dato de lo que leyo la IA: "Banco: Banesco, ..." -> 'Banesco'.
function campoDe(t, claves){
  const m = sinHuella(t).match(new RegExp('(?:' + claves + ')\\s*:\\s*([^,\\]]+)', 'i'));
  return m ? m[1].trim() : '';
}
function normal(x){
  return String(x || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
}
// Palabras demasiado comunes para decir que dos bancos o dos nombres son el mismo.
const PALABRAS_COMUNES = ['banco', 'bank', 'banking', 'universal', 'nacional', 'credito', 'cuenta', 'ahorro', 'ahorros',
                          'corriente', 'digital', 'secure', 'transfer', 'pago', 'movil', 'de', 'del', 'la', 'los', 'las', 'the'];
// true = hablan de lo mismo, false = se contradicen, null = falta alguno de los dos y no se puede comparar.
function parecidos(x, y){
  x = normal(x); y = normal(y);
  if (!x || !y) return null;
  if (x === y || x.indexOf(y) !== -1 || y.indexOf(x) !== -1) return true;
  const ys = y.split(' ');
  return x.split(' ').some(w => w.length >= 4 && PALABRAS_COMUNES.indexOf(w) === -1 && ys.indexOf(w) !== -1);
}
// La MONEDA del deposito: 'USD', 'VES', 'COP', 'PEN', 'BRL', 'MXN', 'CLP', 'ARS', 'UYU', 'PYG', 'BOB', 'CRC', 'DOP',
// 'CUP', 'GTQ', 'HNL', 'NIO', 'EUR', 'USDT' (las de la hoja de tasas), o '' si no se sabe. La IA la escribe en
// "Moneda: USD" (desde el 23/11); en las capturas leidas antes se deduce del monto. El "$" solo no basta:
// Colombia, Mexico, Chile, Argentina, Uruguay, Dominicana y Cuba tambien lo usan, asi que un banco de esos
// paises manda sobre el "$". Ante la duda, '' (y entonces no se compara con las cuentas).
const MONEDA_DEL_BANCO = [
  ['COP', /bancolombia|nequi|daviplata|davivienda|bogota/i],
  ['BOB', /mercantil santa cruz|banco uni[oó]n|bancosol/i],
  ['VES', /banesco|mercantil|provincial|venezuela|\bbdv\b|bicentenario|bancamiga|\bbnc\b|tesoro|banplus|bancaribe|exterior/i],
  ['PEN', /\bbcp\b|interbank|yape|plin/i],
  ['BRL', /nubank|itau|bradesco|\bpix\b/i],
  ['CLP', /bancoestado|banco estado/i],
  ['ARS', /mercado ?pago/i],
  ['MXN', /banorte|azteca/i],
  ['UYU', /\bbrou\b/i],
  ['PYG', /\bueno\b|banco continental|visi[oó]n banco/i],
  ['CRC', /\bbcr\b|banco nacional de costa rica|credomatic/i],
  ['DOP', /banreservas|\bbhd\b|popular dominicano/i],
  ['CUP', /bandec|metropolitano|\bbpa\b/i],
  ['GTQ', /banrural|banco industrial/i],
  ['HNL', /atl[aá]ntida|ficohsa/i],
  ['NIO', /lafise|banpro/i]];
const MONEDA_DE_PALABRA = [
  ['USDT', /usdt|tether/], ['BRL', /r\$|\bbrl\b|reais|reales/], ['DOP', /\bdop\b|rd\$|dominican/], ['NIO', /\bnio\b|c[oó]rdoba|c\$/],
  ['UYU', /\buyu\b|uruguay|\$u\b/], ['BOB', /\bbob\b|bolivian/], ['VES', /\bves\b|\bbs\b|bol[ií]var/], ['COP', /\bcop\b|colombian/],
  ['PEN', /\bpen\b|s\/|\bsoles?\b/], ['MXN', /\bmxn\b|mexican/], ['CLP', /\bclp\b|chilen/], ['ARS', /\bars\b|argentin/],
  ['PYG', /\bpyg\b|guaran|₲|\bgs\b/], ['CRC', /\bcrc\b|col[oó]n|₡/], ['CUP', /\bcup\b|cuban/], ['GTQ', /\bgtq\b|quetzal/],
  ['HNL', /\bhnl\b|lempira/], ['EUR', /\beur\b|€|euros?\b/], ['USD', /\busd\b|\bus\b|d[oó]lar/]];
function monedaDeCaptura(t){
  const x = sinHuella(t);
  const banco = campoDe(x, 'banco|entidad');
  const delBanco = (MONEDA_DEL_BANCO.find(([m, rx]) => rx.test(banco)) || [''])[0];
  const dicha = String(campoDe(x, 'moneda') || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
  if (dicha && dicha !== 'no visible'){
    const m = (MONEDA_DE_PALABRA.find(([c, rx]) => rx.test(dicha)) || [''])[0];
    if (m === 'USD' && delBanco) return delBanco;          // "$" de un banco colombiano son pesos
    return m;
  }
  const seg = String((x.match(/monto\s*:?\s*([^,\]]*(?:,[0-9]{1,2})?)/i) || [])[1] || '').toLowerCase();
  const m = (MONEDA_DE_PALABRA.find(([c, rx]) => c !== 'USD' && rx.test(seg)) || [''])[0];
  if (m) return m;
  if (/\$|\busd\b|d[oó]lar/.test(seg)) return delBanco || 'USD';
  return '';
}
// El monto de una cuenta EN UNA MONEDA: "$10" / "10$" / "10 usd" (dolares), "Bs 12.000" / "12.000 bs",
// "100.000 COP" / "$100.000" (pesos), "S/ 50", "R$ 50", "50 €"... Solo un numero pegado a su moneda, en
// la misma linea (una cedula o un telefono no tienen moneda). null si no hay.
// (Se escriben como /.../.source para no tener que duplicar las barras invertidas.)
const NUM = /([0-9][0-9.,]*[0-9]|[0-9])/.source, ESP = /[ \t]*/.source;
const MARCAS_MONEDA = {
  USD:  [/(?:us\$|(?<![a-z])\$|\busd\b)/.source,  /(?:(?<![a-z])\$|\busd\b|d[oó]lares?\b)/.source],
  USDT: [/(?:\busdt\b)/.source,                   /(?:\busdt\b)/.source],
  VES:  [/(?:\bbs\b\.?|\bves\b)/.source,           /(?:\bbs\b\.?|bol[ií]vares?\b|\bves\b)/.source],
  COP:  [/(?:\bcop\b|(?<![a-z])\$)/.source,        /(?:\bcop\b|\bpesos?\b|(?<![a-z])\$)/.source],
  MXN:  [/(?:\bmxn\b|(?<![a-z])\$)/.source,        /(?:\bmxn\b|\bpesos?\b|(?<![a-z])\$)/.source],
  CLP:  [/(?:\bclp\b|(?<![a-z])\$)/.source,        /(?:\bclp\b|\bpesos?\b|(?<![a-z])\$)/.source],
  ARS:  [/(?:\bars\b|(?<![a-z])\$)/.source,        /(?:\bars\b|\bpesos?\b|(?<![a-z])\$)/.source],
  PEN:  [/(?:s\/\.?|\bpen\b)/.source,              /(?:\bsoles?\b|\bpen\b)/.source],
  BRL:  [/(?:r\$|\bbrl\b)/.source,                 /(?:\breais\b|\breales\b|\bbrl\b)/.source],
  EUR:  [/(?:€|\beur\b)/.source,                   /(?:€|\beur\b|\beuros?\b)/.source],
  BOB:  [/(?:\bbob\b|\bbs\b\.?)/.source,           /(?:\bbob\b|\bbs\b\.?|bolivianos?\b)/.source],
  UYU:  [/(?:\buyu\b|\$u\b|(?<![a-z])\$)/.source,  /(?:\buyu\b|\bpesos?\b|(?<![a-z])\$)/.source],
  PYG:  [/(?:\bpyg\b|\bgs\b\.?|₲)/.source,         /(?:\bpyg\b|\bgs\b\.?|guaran[ií]es\b|₲)/.source],
  CRC:  [/(?:\bcrc\b|₡)/.source,                   /(?:\bcrc\b|colones\b|₡)/.source],
  DOP:  [/(?:\bdop\b|rd\$|(?<![a-z])\$)/.source,   /(?:\bdop\b|\bpesos?\b|(?<![a-z])\$)/.source],
  CUP:  [/(?:\bcup\b|(?<![a-z])\$)/.source,        /(?:\bcup\b|\bpesos?\b|(?<![a-z])\$)/.source],
  GTQ:  [/(?:\bgtq\b|\bq\b\.?)/.source,            /(?:\bgtq\b|quetzales?\b)/.source],
  HNL:  [/(?:\bhnl\b|\bl\b\.?)/.source,            /(?:\bhnl\b|lempiras?\b)/.source],
  NIO:  [/(?:\bnio\b|c\$)/.source,                 /(?:\bnio\b|c[oó]rdobas?\b)/.source]};
function montoEn(t, moneda){
  const mk = MARCAS_MONEDA[moneda];
  if (!mk) return null;
  const antes = new RegExp(mk[0] + ESP + NUM, 'i'), despues = new RegExp(NUM + ESP + mk[1], 'i');
  for (const linea of String(t || '').split('\n')){
    const m = linea.match(antes) || linea.match(despues);
    if (m){ const v = numero(m[1]); if (!isNaN(v)) return v; }
  }
  if (moneda === 'USD'){
    const lineas = String(t || '').split('\n').map(l => l.trim()).filter(Boolean);
    for (let i = lineas.length - 1; i >= 0; i--){
      const m = lineas[i].match(/^(?:monto\s*:?\s*)?([1-9][0-9]{0,3}(?:[.,][0-9]{1,2})?)(?:[ \t]+vip)?$/i);
      if (m){ const v = parseFloat(String(m[1]).replace(',', '.')); if (!isNaN(v) && v > 0) return v; }
    }
  }
  return null;
}
// Como se escribe un monto en esa moneda: "$10", "$10.50", "12.000 Bs", "100.000 COP".
function montoTexto(n, moneda){
  if (typeof n !== 'number' || isNaN(n)) return '?';
  const dec = Math.round(n * 100) % 100 !== 0;
  if (!moneda || moneda === 'USD') return '$' + (dec ? n.toFixed(2) : String(Math.round(n)));
  const partes = (dec ? n.toFixed(2) : String(Math.round(n))).split('.');
  const miles = partes[0].replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return miles + (partes[1] ? ',' + partes[1] : '') + ' ' + (moneda === 'VES' ? 'Bs' : moneda);
}
// Todo lo que se puede comparar de una captura: monto, referencia, banco, destinatario y huella.
function datosDeCaptura(texto, id){
  return { id: id || '', texto, ts: ahora,
           monto: montoDe(texto), ref: refDe(texto), huella: huellaDe(texto),
           banco: campoDe(texto, 'banco|entidad'),
           destino: campoDe(texto, 'destinatario|beneficiario|titular|nombre|enviad[oa] a') };
}
// El MISMO deposito se decide con el monto, la referencia y los datos bancarios (banco y
// destinatario), nunca con uno solo:
//   - la misma foto (huella)                                   -> repetido
//   - cualquier dato que se CONTRADIGA (otro monto, otra referencia, otro banco o destinatario)
//                                                              -> es otro deposito
//   - misma referencia                                         -> repetido
//   - sin referencia: mismo monto Y mismo banco o destinatario -> repetido (aunque pase tiempo)
//   - sin referencia ni banco que comparar: solo el monto y unos pocos minutos (dos pantallas
//     del mismo pago, ej. un Zelle)                            -> repetido
// Si a las dos les falta el monto no se afirma nada: mejor pasar de mas que tragarse un deposito.
function mismoDeposito(a, b){
  if (!a || !b) return false;
  if (a.huella && b.huella && a.huella === b.huella) return true;
  const ma = (a.monto === undefined) ? null : a.monto, mb = (b.monto === undefined) ? null : b.monto;
  if (ma !== null && mb !== null && Math.abs(ma - mb) >= 0.01) return false;
  if (a.ref && b.ref && a.ref !== b.ref) return false;
  const banco = parecidos(a.banco, b.banco), destino = parecidos(a.destino, b.destino);
  if (banco === false || destino === false) return false;
  if (a.ref && b.ref) return true;
  if (ma === null || mb === null) return false;
  if (banco === true || destino === true) return true;
  return Math.abs((a.ts || 0) - (b.ts || 0)) <= MINUTOS_MISMO_DEPOSITO * 60000;
}

// ---------- palabras de cierre ("gracias", "ok") y de confirmacion ("si, esa") ----------
// Palabras que pueden acompanar un "gracias" o un "ok" sin cambiar lo que significa.
// "no" NO esta a proposito: "no gracias" es otra cosa.
const RELLENO = ['ok','oki','okey','okay','okis','oks','okok','okidoki','listo','perfecto','vale','dale','bueno','buena',
  'bien','esta','muy','mucho','muchas','muchisimas','muchisimo','mil','de','verdad','todo','todos','por','su','tu','la','el',
  'lo','le','te','a','al','y','e','que','mi','mis','amigo','amiga','hermano','hermana','mano','pana','bro','parcero','parce',
  'rey','reina','amor','mija','mijo','sr','sra','senor','senora','don','dona','jefe','jefa','veci','vecino','vecina',
  'kelvin','jk','cambios','equipo','ustedes','usted','ud','uds','dios','bendiga','bendiciones','bendicion','saludos',
  'abrazo','abrazos','feliz','buen','buenas','buenos','dia','dias','tarde','tardes','noche','noches','fin','semana',
  'hasta','manana','luego','pronto','chao','chau','bye','igualmente','excelente','genial','chevere','super','fino',
  'recibido','recibida','recibi','llego','llegaron','ya','me','si','ah','aja','oh','eh','uy','hagale','entendido',
  'acuerdo','copiado','enterado','entiendo','va'];
// Lo que lo vuelve un agradecimiento.
const GRACIAS = ['gracias','gracia','grasias','grax','agradezco','agradecido','agradecida','agradecidos','agradecemos',
  'amable','thanks','thank','thx'];
// Lo que lo vuelve un "ok" suelto.
const ACUSE = ['ok','oki','okey','okay','okis','oks','okok','okidoki','listo','perfecto','vale','dale','bien','bueno',
  'entendido','acuerdo','copiado','enterado','entiendo','hagale'];
// Lo que confirma una cuenta propuesta ("¿te lo envio a esta cuenta?" -> "si, esa").
const AFIRMA = ['si','sip','esa','ese','esas','esos','eso','misma','mismo','correcto','correcta','exacto','exacta','confirmo',
  'confirmado','confirmada','afirmativo','claro','asi','es','ok','oki','okey','okis','okok','dale','listo','perfecto','vale','va'];

// "Graciaaaas" = "gracias", "okk" = "ok": las letras repetidas se juntan (en las listas tambien).
const simple = w => w.replace(/(.)\1+/g, '$1');
const S_RELLENO = new Set(RELLENO.map(simple)), S_GRACIAS = new Set(GRACIAS.map(simple)), S_ACUSE = new Set(ACUSE.map(simple));
const S_AFIRMA = new Set(AFIRMA.map(simple));
const esRisa = w => /^(ja|je|ji|ha)+j?$/.test(w);
const EMOJIS_OK = /👍|👌|✅|🫡|🤝|❤|🧡|💛|💚|💙|💜|🖤|🤍|😂|🤣|😅|😁|😀|😃|😄|😊|🙂|😉|😎|🥳|🎉|💪|🙌|👏|🫶|😘|🥰|😍|🔥/gu;
function palabrasDe(t){
  return String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/🙏/g, ' gracias ').replace(/👍|👌|✅|🫡/g, ' ok ')
    .replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean).map(simple);
}
// 'vacio' | 'gracias' | 'acuse' | '' (cualquier otra cosa: la IA)
function tipoDeCierre(textos){
  // Lo citado no cuenta: solo lo que escribio ahora.
  const crudo = textos.map(t => String(t || '').replace(/\[el cliente respondio citando[^\]]*\]/gi, ' ')).join('\n').trim();
  if (!crudo) return 'vacio';
  if (/[?¿]/.test(crudo)) return '';                       // una pregunta nunca es un cierre
  const w = palabrasDe(crudo);
  if (!w.length){
    // Solo emojis. Los de "ok", risa o carino (👍 😂 ❤️) son como un "ok". Los de preocupacion o
    // duda (😔 🤔 🚨 🤷) NO: ahi conviene que la IA pregunte que pasa. Un "." tambien va a la IA.
    const resto = crudo.replace(EMOJIS_OK, '').replace(/[\u{1F3FB}-\u{1F3FF}\uFE0F\u200D]/gu, '').replace(/[\s.,!¡]+/g, '');
    return (/\p{Extended_Pictographic}/u.test(crudo) && !resto) ? 'acuse' : '';
  }
  const frase = w.join(' ');
  if (/(^| )gracias a dios( |$)/.test(frase)) return '';      // "bien, gracias a Dios" contesta un "como estas?"
  if (/(^| )y (tu|usted|ustedes|ud|uds|vos)( |$)/.test(frase)) return '';   // "bien y tu" pregunta de vuelta
  const sobra = (x, propias) => !(propias.has(x) || S_RELLENO.has(x) || esRisa(x));
  if (w.some(x => S_GRACIAS.has(x)) && !w.some(x => sobra(x, S_GRACIAS))) return 'gracias';
  if (w.some(x => S_ACUSE.has(x)) && !w.some(x => sobra(x, S_ACUSE))) return 'acuse';
  return '';
}
// Si el ultimo mensaje del bot fue una pregunta (lo anota "Redis Marcar Pregunta" cada vez que la
// IA contesta). true / false / null = no se sabe (Redis caido): ante la duda contesta la IA.
function ultimoFuePregunta(){
  let j;
  try { j = $('Redis Leer Pregunta').first().json || {}; } catch(e){ return null; }
  if (j.error) return null;
  return String(j.pregunta || '') === '1';
}

// ---------- depositos ya registrados en Supabase ----------
// Pueden ser de hace semanas, asi que solo se toman como EL MISMO deposito con la misma foto o la
// misma referencia (larga). "Mismo monto y mismo banco" es normal en un cliente que deposita lo
// mismo cada semana. Las operaciones canceladas no cuentan.
const hechosTabla = [];
for (const r of historial){
  if (r.estado === 'cancelada') continue;
  const cs = listaDe(r.capturas);
  if (cs.length) cs.forEach(c => hechosTabla.push({ ref: String((c && c.ref) || ''), monto: (c && typeof c.monto === 'number') ? c.monto : null, huella: String((c && c.huella) || '') }));
  else hechosTabla.push({ ref: String(r.ref_deposito || ''), monto: (r.monto_deposito === null || r.monto_deposito === undefined) ? null : Number(r.monto_deposito), huella: String(r.huella_foto || '') });
}
function mismoDepositoViejo(a, b){
  if (a.huella && b.huella && a.huella === b.huella) return true;
  if (!a.ref || !b.ref || a.ref !== b.ref || a.ref.length < 6) return false;
  if (a.monto !== null && a.monto !== undefined && b.monto !== null && Math.abs(a.monto - b.monto) >= 0.01) return false;
  return true;
}

// ---------- "la misma cuenta de siempre" ----------
// El bot NO ofrece listas de beneficiarios (a algunos clientes los enreda). Solo si el cliente lo
// pide ("a la misma de siempre", "igual que la otra vez") y ya mando la captura, se le muestra la
// ultima cuenta que uso y se le pide un "si". Sin captura, "la misma cuenta" casi siempre habla de
// NUESTRA cuenta (donde deposita): eso lo contesta el agente como siempre.
function pideLaMisma(t){
  t = String(t || '');
  if (/[?¿]/.test(t)) return false;
  const x = ' ' + t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim() + ' ';
  return / mism[ao]s? (cuenta|cuentas|datos|persona|beneficiari[ao]|destinatari[ao]) /.test(x)
      || / (la|el|los|las) mism[ao]s? (de|que) (siempre|antes|la otra vez|la vez pasada|la ultima vez|ayer|la anterior) /.test(x)
      || / (la|el) de siempre /.test(x)
      || / igual que (la otra vez|antes|siempre|la vez pasada|ayer|la anterior) /.test(x);
}
function esAfirmacion(t){
  t = String(t || '');
  if (/[?¿]/.test(t)) return false;
  const w = palabrasDe(t);
  if (!w.length || w.indexOf('no') !== -1) return false;
  return w.some(x => S_AFIRMA.has(x) && x !== 'es' && x !== 'asi') && w.every(x => S_AFIRMA.has(x) || S_RELLENO.has(x) || esRisa(x));
}
// La cuenta de la vez pasada se muestra SIN su monto: el de hoy puede ser otro, y el grupo vería
// un monto viejo en la cabecera.
function sinMontos(t){
  return String(t || '').split('\n').map(l => l
      .replace(/monto\s*:?\s*\$?\s*[0-9][0-9.,]*\s*(\$|usd|dolares|dolar)?/gi, '')
      .replace(/\$\s*[0-9][0-9.,]*/g, '')
      .replace(/[0-9][0-9.,]*\s*(\$|usd\b|dolares|dolar)/gi, '')
      .trim())
    .filter(l => l.length).join('\n');
}

// ===== CUENTAS DESTINO, UNA POR BLOQUE (lo usan "Separar Cuentas", "Armar Filas Noche" y "Revisar Operacion") =====
// Los nombres son propios (montoDelBloque, limpiarNotasBot...) para no chocar con los de "Revisar Operacion".
// Las notas que escribe el propio bot al leer una imagen no son cuentas del cliente.
function limpiarNotasBot(t){
  return String(t || '')
    .replace(/\[El cliente envio un COMPROBANTE[^\]]*\]/gi, '')
    .replace(/\[El cliente envio una imagen que no parece[^\]]*\]/gi, '')
    .replace(/\[El cliente envio una imagen con una CUENTA bancaria\.?\s*Datos:\s*([^\]]*)\]/gi, 'Cuenta (imagen): $1')
    .trim();
}

// Monto del bloque: "$30", "30$", "30 usd", "$30,50". Si no hay, null.
// Primero se busca "$30" y despues "30$" EN LA MISMA LINEA. Con el salto de linea permitido, una
// cedula con "$60" en la linea de abajo salia como monto ("Ci 11111111 / $60" -> $11111111).
function montoDelBloque(t){
  const s = String(t);
  const m = s.match(/\$[ \t]*([0-9]+(?:[.,][0-9]{1,2})?)/) || s.match(/([0-9]+(?:[.,][0-9]{1,2})?)[ \t]*(?:\$|usd|dolares|dolar)/i);
  if (m){
    const v = parseFloat(String(m[1]).replace(',', '.'));
    if (!isNaN(v)) return v;
  }
  // Respaldo: linea que trae SOLO el monto sin signo $ (ej. "20", "35,50", "20 vip").
  // Nunca empieza en 0 (evita 0102/0105) y maximo 4 digitos enteros (evita cedulas).
  const lineas = s.split('\n').map(l => l.trim()).filter(Boolean);
  for (let i = lineas.length - 1; i >= 0; i--){
    const m2 = lineas[i].match(/^(?:monto\s*:?\s*)?([1-9][0-9]{0,3}(?:[.,][0-9]{1,2})?)(?:[ \t]+vip)?$/i);
    if (m2){
      const v2 = parseFloat(String(m2[1]).replace(',', '.'));
      if (!isNaN(v2) && v2 > 0) return v2;
    }
  }
  return null;
}

const CLAVES_CUENTA = ['bancolombia','nequi','pago movil','banco','cuenta','titular','cedula','cc ',' ci ',
                'swift','interbank','binance','zelle','pichincha','guayaquil','produbanco','pacifico',
                'bancolombia','ahorro','corriente','banesco','mercantil','provincial','bdv','bicentenario',
                'bancamiga','davivienda','daviplata','plin','yape','paypal','usdt','wallet','billetera'];
// Un bloque tambien es una cuenta si trae un numero largo o un correo, aunque no diga "banco":
// asi no se pierde el caso del 20/11 (pais, cuenta de 20 digitos, titular, cedula, monto).
function esBloqueCuenta(bloque){
  const bajo = ' ' + bloque.toLowerCase() + ' ';
  if (CLAVES_CUENTA.some(k => bajo.indexOf(k) !== -1)) return true;
  if (/[0-9]{10,}/.test(bajo.replace(/([0-9])[ .-](?=[0-9])/g, '$1'))) return true;
  return /[^ @]+@[^ @]+\.[a-z]{2,}/.test(bajo);
}

// ---------- cuantas cuentas trae un mensaje ----------
// Antes se partia el mensaje en cada renglon vacio. Pero muchos clientes escriben UNA cuenta con
// renglones vacios en el medio ("Banco / (vacio) / numero / (vacio) / titular y cedula / (vacio) / $60"),
// y al grupo iban 2 o 3 publicaciones sin monto (revision de los chats reales, 21/11). Ahora las cuentas
// se cuentan por lo que las identifica: un numero de cuenta o telefono, un correo o una billetera.
// La cedula NO cuenta: "C.I: 0900000001" tiene 10 digitos pero no es otra cuenta.
function tieneIdentificador(p){
  for (const l of String(p).split('\n')){
    // Tampoco un telefono de contacto ("Contactanos al 09...", "WhatsApp 09...").
    const sinCedula = l.replace(/(c\.?\s?i\b\.?|c\.?\s?c\b\.?|c[eé]d(ula)?\b\.?|rif\b|dni\b|pasaporte|\b[ve]-)\s*:?\s*[0-9][0-9 .\-]*/gi, ' ')
                       .replace(/(cont[aá]ct\w*|whats?app|wsp)\s*(al|:)?\s*\+?[0-9][0-9 .\-]*/gi, ' ');
    if (/[0-9]{10,}/.test(sinCedula.replace(/([0-9])[ .\-](?=[0-9])/g, '$1'))) return true;
    if (/[^\s@]+@[^\s@]+\.[a-z]{2,}/i.test(l)) return true;
    if (/(^|\s)[A-Za-z0-9]{26,}(\s|$)/.test(l)) return true;
  }
  return false;
}
// Con que suele empezar una cuenta (para saber donde empieza la siguiente).
const BANCOS_INICIO = /(banco|bank|bancolombia|nequi|daviplata|pago\s*m[oó]vil|zelle|binance|pichincha|guayaquil|produbanco|pac[ií]fico|banesco|mercantil|provincial|bdv|bicentenario|bancamiga|bnc|davivienda|interbank|bcp|scotiabank|yape|plin|paypal|usdt)/i;
// Un pedazo que es solo el monto ("$60", "40$", "Monto 25 usd").
const soloMonto = p => String(p).length <= 30 && montoDelBloque(p) !== null && !/[0-9]{6,}/.test(String(p).replace(/[ .,\-]/g, ''));
// Un pedazo que parece el nombre del titular (pocas palabras, solo letras). La charla no ("gracias amigo").
const CHARLA = /\b(hola|buen[oa]s?|d[ií]as|tardes|noches|gracias|porfa|favor|amig[oa]|herman[oa]|ok|listo|dale|saludos|bendiciones|av[ií]same|avisa|espero|cuando|llegue)\b/i;
const nombreProbable = p => /^[A-Za-zÁÉÍÓÚáéíóúÑñÜü .']{3,60}$/.test(String(p)) && String(p).trim().split(/\s+/).length <= 5 && !CHARLA.test(p);
function cuentasDelMensaje(t){
  const partes = String(t).split(/\n\s*\n+/).map(x => x.trim()).filter(Boolean);
  const sirve = p => esBloqueCuenta(p) || soloMonto(p) || nombreProbable(p);
  // De cada cuenta se quita lo que viene antes de sus datos (el saludo) y la charla.
  const armar = piezas => { const d = piezas.findIndex(p => esBloqueCuenta(p)); return d === -1 ? '' : piezas.slice(d).filter(sirve).join('\n'); };
  const conId = partes.filter(tieneIdentificador).length;
  if (conId <= 1) return [armar(partes)].filter(Boolean);          // UNA sola cuenta, aunque traiga renglones vacios
  // VARIAS cuentas: cada una empieza con su banco o su numero; el titular, la cedula y el monto que vienen
  // despues son de esa misma cuenta.
  const grupos = [];
  let actual = null;
  for (const p of partes){
    const id = tieneIdentificador(p);
    const otra = actual && actual.id && (id || (BANCOS_INICIO.test(p) && !soloMonto(p)));
    if (!actual || otra){ actual = { piezas: [], id: false }; grupos.push(actual); }
    actual.piezas.push(p);
    if (id) actual.id = true;
  }
  return grupos.map(g => armar(g.piezas)).filter(Boolean);
}

// Un bloque por cuenta, con la cabecera "nombre - $monto". Se recorre mensaje por mensaje para que
// cada bloque conserve el id del mensaje del que salio (para citarselo al cliente despues).
// Si no se reconoce ningun bloque (lo escribio de una forma rara), va todo junto, como antes: es
// preferible a dejar a la operadora sin la cuenta.
// El monto del deposito: la suma de las capturas, solo si se les leyo el monto a TODAS (si no, el de
// respaldo, o nada). Sirve para la cabecera cuando el cliente mando UNA sola cuenta sin monto.
function montoDelDeposito(ro, respaldo){
  const cs = ((ro && ro.registro) || {}).capturas || [];
  if (new Set(cs.map(c => c.moneda).filter(Boolean)).size > 1) return null;   // monedas distintas: no se suman (28/12)
  if (cs.length && cs.every(c => typeof c.monto === 'number' && !isNaN(c.monto))) return Math.round(cs.reduce((a, c) => a + c.monto, 0) * 100) / 100;
  return (typeof respaldo === 'number' && !isNaN(respaldo)) ? respaldo : null;
}

function fmtMonto(n){
  const r = Math.round(n * 100) / 100;
  return Number.isInteger(r) ? String(r) : r.toFixed(2);
}
function reemplazarMontoEnBloque(t, montoViejo, montoNuevo){
  const s = String(t || '');
  const nuevoStr = fmtMonto(montoNuevo);
  let cambiado = false;
  const rep = re => s.replace(re, (full, num) => {
    if (cambiado) return full;
    const v = parseFloat(String(num).replace(',', '.'));
    if (!isNaN(v) && Math.abs(v - montoViejo) < 0.01) {
      cambiado = true;
      return full.replace(num, nuevoStr);
    }
    return full;
  });
  let res = rep(/\$[ \t]*([0-9]+(?:[.,][0-9]{1,2})?)/g);
  if (!cambiado) res = rep(/([0-9]+(?:[.,][0-9]{1,2})?)[ \t]*(?:\$|usd|dolares|dolar)/gi);
  return res;
}
function bloquesDeCuentas(lista, nombre, todoSiNada, idTodo, montoDeposito, opts){
  opts = opts || {};
  const modoTarifa = opts.modoTarifa || 'detal';
  const comisionVip = (typeof opts.comisionVip === 'number' && opts.comisionVip >= 0) ? opts.comisionVip : 0;
  const esVipGlobal = Boolean(opts.esVipGlobal);
  const monedaDeposito = String(opts.monedaDeposito || '');
  const esDetalUsd = (!modoTarifa || modoTarifa === 'detal') && (!monedaDeposito || monedaDeposito === 'USD');
  const permiteVip = esDetalUsd && comisionVip > 0;
  const out = [];
  for (const m of (lista || [])){
    const t = limpiarNotasBot(m && m.texto);
    if (!t) continue;
    for (const bloque of cuentasDelMensaje(t)){
      const monto = montoDelBloque(bloque);
      const mencionoVip = /\bvip\b/i.test(bloque);
      const vip = permiteVip && mencionoVip;
      out.push({ cuenta: nombre + (monto !== null ? ' - $' + monto : '') + '\n\n' + bloque, idCuenta: (m && m.id) || '', monto, texto: bloque, vip, mencionoVip });
    }
  }
  if (!out.length){
    const todo = String(todoSiNada || '').trim();
    if (todo){
      const mencionoVip = /\bvip\b/i.test(todo);
      const vip = permiteVip && mencionoVip;
      out.push({ cuenta: nombre + '\n\n' + todo, idCuenta: idTodo || '', monto: null, texto: todo, vip, mencionoVip });
    }
  }
  if (out.length === 1 && esVipGlobal){
    out[0].mencionoVip = true;
    if (permiteVip) out[0].vip = true;
  }
  const limpiarPalabraVip = txt => String(txt || '').replace(/[ \t]*\bvip\b[ \t]*/gi, ' ').replace(/[ \t]+\n/g, '\n').replace(/\n[ \t]+/g, '\n').replace(/[ \t]{2,}/g, ' ').trim();
  // UNA sola cuenta y sin monto: va con el monto del deposito (21/11). Si es VIP (con comision activa), descuenta la comision VIP ($1).
  if (out.length === 1 && out[0].monto === null && typeof montoDeposito === 'number' && !isNaN(montoDeposito)){
    if (out[0].vip && montoDeposito > comisionVip){
      out[0].monto = Math.round((montoDeposito - comisionVip) * 100) / 100;
      out[0].cuenta = nombre + ' - $' + fmtMonto(out[0].monto) + ' VIP\n\n' + out[0].texto;
    } else {
      if (!permiteVip && out[0].mencionoVip) out[0].texto = limpiarPalabraVip(out[0].texto);
      out[0].monto = montoDeposito;
      out[0].cuenta = nombre + ' - $' + montoDeposito + '\n\n' + out[0].texto;
    }
    return out;
  }
  // Sin VIP activo (ej. Promo Navidena sin comision de $1): si el cliente puso "VIP" por costumbre y resto $1,
  // devolvemos ese $1 para pasar el monto completo del deposito y limpiamos la palabra VIP.
  if (!permiteVip && esDetalUsd && out.some(c => c.mencionoVip)){
    const todasConMonto = out.every(c => typeof c.monto === 'number' && !isNaN(c.monto));
    if (todasConMonto && typeof montoDeposito === 'number' && !isNaN(montoDeposito)){
      const nMencion = out.filter(c => c.mencionoVip).length;
      const suma = Math.round(out.reduce((a, c) => a + Number(c.monto), 0) * 100) / 100;
      if (nMencion > 0 && Math.abs((suma + nMencion) - montoDeposito) <= 0.05){
        for (const c of out){
          if (c.mencionoVip){
            const viejo = c.monto;
            c.monto = Math.round((viejo + 1) * 100) / 100;
            c.texto = reemplazarMontoEnBloque(c.texto, viejo, c.monto);
          }
        }
      }
    }
    for (const c of out){
      if (c.mencionoVip){
        c.texto = limpiarPalabraVip(c.texto);
        c.cuenta = nombre + (c.monto !== null ? ' - $' + fmtMonto(c.monto) : '') + '\n\n' + c.texto;
      }
    }
  }
  // Comision VIP ($1 por cada cuenta VIP): si el cliente puso el monto bruto del deposito sin restar la comision, se resta aqui.
  if (permiteVip && out.some(c => c.vip)){
    const todasConMonto = out.every(c => typeof c.monto === 'number' && !isNaN(c.monto));
    if (todasConMonto && typeof montoDeposito === 'number' && !isNaN(montoDeposito)){
      const suma = Math.round(out.reduce((a, c) => a + Number(c.monto), 0) * 100) / 100;
      if (Math.abs(suma - montoDeposito) <= 0.05){
        for (const c of out){
          if (c.vip && c.monto > comisionVip){
            const viejo = c.monto;
            c.monto = Math.round((viejo - comisionVip) * 100) / 100;
            c.texto = reemplazarMontoEnBloque(c.texto, viejo, c.monto);
          }
        }
      }
    }
    for (const c of out){
      if (c.vip){
        c.cuenta = nombre + (c.monto !== null ? ' - $' + fmtMonto(c.monto) : '') + ' VIP\n\n' + c.texto;
      }
    }
  }
  return out;
}

// ---------- lo que llego ahora ----------
// EFECTIVO EN EL LOCAL CON EQUIPO (23/12, Kelvin): reconoce pagos en efectivo dejados con
// Alicia, Dario, Kelvin, Juan Carlos, Carolina o Glendys (ej. "Ya te deje con Alicia 120$").
const EQUIPO_EFECTIVO = [
  { rx: /\bjuan\s+carlos\b/i, nombre: 'Juan Carlos' },
  { rx: /\balicia\b/i, nombre: 'Alicia' },
  { rx: /\bdar[ií]o\b/i, nombre: 'Darío' },
  { rx: /\bkelvin\b/i, nombre: 'Kelvin' },
  { rx: /\bcarolina\b/i, nombre: 'Carolina' },
  { rx: /\bglendys\b/i, nombre: 'Glendys' }
];
function efectivoEquipoDe(textoCrudo, msgId){
  const t = textoDelCliente(String(textoCrudo || '')).trim();
  if (!t || RX_CAPTURA.test(String(textoCrudo || ''))) return null;
  const norm = t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const personaObj = EQUIPO_EFECTIVO.find(e => e.rx.test(t) || e.rx.test(norm));
  if (!personaObj) return null;
  const contextoEntrega = /\b(deje|dejado|dejo|entregue|entregado|entrego|di|pague|pagado|abone|abono|efectivo|local|oficina|en\s+mano|recibio)\b/.test(norm)
    || new RegExp('\\b(con|a)\\s+' + personaObj.nombre.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, '\\s+') + '\\b').test(norm);
  if (!contextoEntrega) return null;
  if (/[?¿]/.test(t) && !/\b(ya|ahi|aqui|aca)\s+(te\s+|le\s+)?(deje|entregue|di|pague|abone)\b/.test(norm)) return null;
  // Buscar el monto en USD en la(s) linea(s) del mensaje que mencionan al equipo (para no confundir con cuentas pegadas abajo)
  const lineas = t.split('\n').map(l => l.trim()).filter(Boolean);
  const lineaEq = lineas.find(l => personaObj.rx.test(l) || personaObj.rx.test(l.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''))) || t;
  const sinNumsLargos = lineaEq.replace(/[0-9]{6,}/g, ' ');
  const m = sinNumsLargos.match(/(?:\$|usd|us\$)[ \t]*([0-9]+(?:[.,][0-9]{1,2})?)/i)
         || sinNumsLargos.match(/([0-9]+(?:[.,][0-9]{1,2})?)[ \t]*(?:\$|usd|dolares|dolar)/i)
         || sinNumsLargos.match(/(?:con|a)\s+(?:juan\s+carlos|alicia|dar[ií]o|kelvin|carolina|glendys)[^\d]{0,12}([1-9][0-9]{0,3}(?:[.,][0-9]{1,2})?)\b/i)
         || sinNumsLargos.match(/\b([1-9][0-9]{0,3}(?:[.,][0-9]{1,2})?)\b[^\d]{0,15}(?:con|a)\s+(?:juan\s+carlos|alicia|dar[ií]o|kelvin|carolina|glendys)/i);
  if (!m) return null;
  const monto = parseFloat(String(m[1]).replace(',', '.'));
  if (isNaN(monto) || monto <= 0) return null;
  const persona = personaObj.nombre;
  return {
    id: msgId || '',
    texto: '[El cliente envio un COMPROBANTE de efectivo en local con ' + persona + ': Monto: $' + fmtMonto(monto) + ', Moneda: USD]',
    ref: 'EFECTIVO-' + persona.toUpperCase().replace(/\s+/g, '') + '-' + String(msgId || ahora).slice(-8),
    monto,
    moneda: 'USD',
    huella: '',
    banco: 'Efectivo (' + persona + ')',
    destino: persona,
    esEfectivo: true,
    efectivoPersona: persona
  };
}
const RX_CAPTURA = /\[El cliente envio un COMPROBANTE[^\]]*\]/i;
const capturas = [];
for (const m of mensajes){
  const t = String((m && m.texto) || '');
  const c = t.match(RX_CAPTURA);
  if (c) capturas.push(datosDeCaptura(c[0], (m && m.id) || ''));
  else {
    const ef = efectivoEquipoDe(t, (m && m.id) || '');
    if (ef) capturas.push(ef);
  }
}

// Una cuenta: SIN captura de por medio, solo con datos firmes. CON una captura (en este envio o
// esperando guardada), tambien un texto con palabras de cuenta o banco, pero nunca una pregunta.
// La operadora pidio VERIFICAR los datos de una cuenta de este cliente (nodo "Marcar Corregir Datos"):
// lo que mande ahora con datos de cuenta es la correccion, aunque no traiga captura (ver 'correccion').
const corregir = (op.corregir && typeof op.corregir.ts === 'number' && (typeof op.corregir.hasta === 'number' ? ahora <= op.corregir.hasta : (ahora - op.corregir.ts) <= HORAS_CORREGIR * 3600000)) ? op.corregir : null;
const hayCaptura = capturas.length > 0 || capturasGuardadas.length > 0;
const cuentasAhora = [];
for (const m of mensajes){
  const resto = textoDelCliente(String((m && m.texto) || ''));
  if (!resto || esCuentaNuestra(resto)) continue;
  if (pideLaMisma(resto) && !datosFirmes(resto)) continue;      // "a la misma cuenta de siempre" no ES una cuenta
  // El PIE DE FOTO de una captura solo cuenta como cuenta si TRAE datos de cuenta: un numero largo, un correo,
  // una billetera, o palabras de cuenta con un numero de 6 digitos o mas. "Buenos dias", "aqui mi pago" o
  // "para la cuenta de mi mama" son charla, no la cuenta (pedido de Kelvin, 24/11).
  const esPie = RX_CAPTURA.test(String((m && m.texto) || ''));
  const esMsgEfectivo = !!efectivoEquipoDe(String((m && m.texto) || ''), (m && m.id) || '');
  const conDatos = tieneDatosDeCuenta(resto);
  const esCuenta = esPie ? conDatos : (esMsgEfectivo ? conDatos : (datosFirmes(resto) || (corregir && resto.indexOf('?') === -1 && pareceCuenta(resto)) || (hayCaptura && resto.indexOf('?') === -1 && conDatos)));
  if (esCuenta) cuentasAhora.push({ id: (m && m.id) || '', texto: resto });
}

// "La misma de siempre": si el turno pasado se le propuso una cuenta y ahora dice "si", es esa.
// Si dice otra cosa, la propuesta se olvida (y se le vuelve a pedir la cuenta).
const textoAhora = mensajes.map(m => textoDelCliente(String((m && m.texto) || ''))).filter(Boolean).join('\n');
const propuestaVieja = (op.cuentaPropuesta && vigente(op.cuentaPropuesta) && Array.isArray(op.cuentaPropuesta.mensajes)) ? op.cuentaPropuesta.mensajes : [];
let pideMisma = false, propuestaNueva = null;
if (!cuentasAhora.length && propuestaVieja.length && esAfirmacion(textoAhora)){
  propuestaVieja.forEach(m => cuentasAhora.push({ id: m.id || '', texto: m.texto }));
} else if (!cuentasAhora.length && hayCaptura && pideLaMisma(textoAhora)){
  pideMisma = true;
  // Hay una fila por cuenta: las de la ultima operacion comparten el id de la captura.
  const filaCuenta = historial.find(r => r.estado !== 'cancelada' && listaDe(r.cuentas).some(c => c && c.texto));
  const filasOp = !filaCuenta ? [] : historial.filter(r => r.estado !== 'cancelada'
    && (filaCuenta.id_msg_captura ? r.id_msg_captura === filaCuenta.id_msg_captura : r.id === filaCuenta.id));
  const cs = [].concat.apply([], filasOp.map(r => listaDe(r.cuentas))).filter(c => c && c.texto);
  if (cs.length === 1){                       // si la vez pasada fueron varias, se le piden los datos
    const texto = sinMontos(cs[0].texto);
    if (texto) propuestaNueva = { mensajes: [{ id: '', texto }], ts: ahora, hasta: venceEn(ahora) };
  }
}

// ----- la frase del voucher (frase_voucher_jk.js, 29/12): solo en el detal y con depositos en bancos de Ecuador -----
const voucherDe = c => ((!base.modo || base.modo === 'detal') && c && !c.esEfectivo && esEcuadorJK(c.banco, monedaDeCaptura(c.texto))) ? voucherDeJK(c.texto) : null;
const faltaLaFrase = c => { const v = voucherDe(c); return !!v && v.papel && v.frase === 'no'; };
// La foto que manda DESPUES de pedirle la frase es el MISMO deposito, no otro (dos papeles juntos si pueden ser dos depositos seguidos).
const mismoVoucher = (c, x) => { const v = voucherDe(c); return !!v && v.papel && faltaLaFrase(x) && mismoPapelJK(c, x); };
// Si ya se le pidio la frase, basta el mismo monto: en el papel hay varios numeros (documento, control, cajero) y la IA no siempre lee el mismo.
const papelPedido = (c, x) => { const v = voucherDe(c); return !!(op.faltaFrase && vigente(op.faltaFrase)) && !!v && v.papel && faltaLaFrase(x)
  && typeof c.monto === 'number' && typeof x.monto === 'number' && Math.abs(c.monto - x.monto) < 0.01; };
// Al grupo va la foto que ya trae la frase.
function conLaFrase(g, c){
  const v = voucherDe(c);
  if (faltaLaFrase(g) && v && v.papel && v.frase !== 'no'){ g.id = c.id; g.texto = c.texto; }
}
const nuevas = [];
for (let i = 0; i < capturas.length; i++){
  const c = capturas[i];
  const antes = capturas.slice(0, i).find(x => mismoDeposito(c, x));
  if (antes){ c.clase = antes.clase; if (antes.clase === 'nueva') conLaFrase(antes, c); continue; }             // otra pantalla del mismo pago, en el mismo envio
  if (hechos.some(h => mismoDeposito(c, h)) || hechosTabla.some(h => mismoDepositoViejo(c, h))){ c.clase = 'repetida'; continue; }
  const g = capturasGuardadas.find(x => mismoDeposito(c, x)) || capturasGuardadas.find(x => mismoVoucher(c, x)) || capturasGuardadas.find(x => papelPedido(c, x));
  if (g){                                                    // la volvio a mandar mientras falta la cuenta
    c.clase = 'guardada';
    conLaFrase(g, c);
    if (!g.ref && c.ref) g.ref = c.ref;
    if (!g.huella && c.huella) g.huella = c.huella;
    if (!g.banco && c.banco) g.banco = c.banco;
    if (!g.destino && c.destino) g.destino = c.destino;
    continue;
  }
  c.clase = 'nueva';
  nuevas.push(c);
}
const todasRepetidas = capturas.length > 0 && capturas.every(c => c.clase === 'repetida');

// Varias cuentas (en un mensaje o en varios) se juntan; la misma cuenta escrita dos veces, no.
// Por cada cuenta se queda la version CON monto (21/11: si la mando sin monto, se le pide y la vuelve a
// mandar con monto); si las dos tienen o no tienen monto, la mas completa (ej. ahora con el banco y el
// titular). Los mensajes viejos que ya no aportan ninguna cuenta se descartan: asi al grupo no van repetidas.
// Si las dos traen monto y es DISTINTO, gana la mas nueva: es una correccion (23/11: "tu deposito es de
// $10 pero la cuenta dice $15" -> la manda de nuevo con $10).
// Cada cuenta lleva dos montos: 'monto' (el que tenga: "$10", o en la moneda del deposito) para saber
// si trae monto, y 'enMoneda' (solo en la moneda del deposito) para sumarla y compararla con el deposito.
function depurarCuentas(msgs, conservarRepetidas){
  const gana = {};
  const extras = [];
  msgs.forEach((m, i) => {
    let bl = bloquesDeCuentas([m], '', '', '', null).map(b => b.texto);
    if (!bl.length) bl = [String((m && m.texto) || '')];
    for (const texto of bl){
      const enMoneda = monedaDep ? montoEn(texto, monedaDep) : null;
      const monto = (monedaDep && monedaDep !== 'USD' && enMoneda !== null) ? enMoneda : (montoDelBloque(texto) !== null ? montoDelBloque(texto) : enMoneda);
      const clave = datosDe(texto).sort().join('|') || normal(texto);
      const g = gana[clave], con = monto !== null;
      const item = { i, con, largo: texto.length, monto, enMoneda, vip: /\bvip\b/i.test(texto), clave };
      if (conservarRepetidas && g && con && g.con) {
        extras.push(item);
        continue;
      }
      const corrige = g && con && g.con && Math.abs(monto - g.monto) >= 0.01;
      if (!g || (con && !g.con) || corrige || (con === g.con && texto.length >= g.largo)) gana[clave] = item;
    }
  });
  const cuentas = Object.keys(gana).map(k => gana[k]).concat(extras);
  return { mensajes: msgs.filter((m, i) => cuentas.some(c => c.i === i)).map(m => ({ id: m.id || '', texto: m.texto })), cuentas };
}
const capturasOp = capturasGuardadas.concat(nuevas);
const vipGuardado = !!(op.vip && vigente(op.vip));
const mencionoVip = /\bvip\b/i.test(textoAhora) || cuentasAhora.some(m => /\bvip\b/i.test(String(m.texto || '')));
const montosCap = capturasOp.map(c => c.monto);
// Depositos en monedas distintas (dolares y bolivares) no se suman: no hay UN monto del deposito (28/12).
const monedasCap = capturasOp.map(c => monedaDeCaptura(c.texto));
const monedasDistintas = new Set(monedasCap.filter(Boolean)).size > 1;
const montoDeposito = (!monedasDistintas && capturasOp.length && montosCap.every(m => typeof m === 'number' && !isNaN(m))) ? montosCap.reduce((a, b) => a + b, 0) : null;
// La moneda del deposito: la de TODAS sus capturas (si son de monedas distintas o no se sabe, '').
const monedaDep = (monedasCap.length && monedasCap.every(m => m && m === monedasCap[0])) ? monedasCap[0] : '';

// ---------- ¿el deposito cuadra con las cuentas? (pedido de Kelvin, 23/11) ----------
// En la MISMA moneda: si deposito en dolares, las cuentas en dolares ("$10"); si deposito en pesos,
// bolivares o soles, las cuentas en esa moneda ("100.000 COP", "Bs 12.000"). La suma tiene que dar
// EXACTO lo que dice la captura. Solo se compara cuando se sabe la moneda del deposito, se leyo su
// monto y TODAS las cuentas traen su monto en esa moneda. Si difieren en mas de 20 veces, es otra
// moneda leida mal: no se compara. null = no se puede comparar (y la operacion sigue como siempre).
function cuadreDe(cuentas){
  if (!monedaDep || montoDeposito === null || !cuentas.length || cuentas.some(c => c.enMoneda === null)) return null;
  const suma = Math.round(cuentas.reduce((a, c) => a + c.enMoneda, 0) * 100) / 100;
  const deposito = Math.round(montoDeposito * 100) / 100;
  if (suma <= 0 || deposito <= 0 || Math.max(suma, deposito) / Math.min(suma, deposito) > 20) return null;
  let cuadra = Math.abs(suma - deposito) <= MARGEN_CUADRE + 0.001, ajusteNavidadVip = false;
  // Tasa VIP en USD (solo detal): si hay VIP con comision en Sheets, acepta deposito - mult * com.
  // Si NO hay VIP activo (ej. Promo Navidena sin comision de $1) y el cliente resto $1 por costumbre,
  // igual aprueba y marca ajusteNavidadVip para pasar el monto completo del deposito sin etiqueta VIP.
  if (!cuadra && monedaDep === 'USD' && (!base.modo || base.modo === 'detal')) {
    const nVip = cuentas.filter(c => c.vip).length;
    const hayVip = nVip > 0 || vipGuardado || mencionoVip;
    if (hayVip) {
      const listaVip = Array.isArray(base.lista) ? base.lista.filter(p => typeof p.ComisionVIP_USD === 'number' && p.ComisionVIP_USD > 0) : [];
      const mult = Math.max(nVip, 1);
      if (listaVip.length) {
        const coms = [...new Set(listaVip.map(p => p.ComisionVIP_USD))];
        cuadra = coms.some(com => Math.abs(suma - (deposito - mult * com)) <= MARGEN_CUADRE + 0.001);
      } else if (Math.abs(suma - (deposito - mult * 1)) <= MARGEN_CUADRE + 0.001) {
        cuadra = true;
        ajusteNavidadVip = true;
      }
    }
  }
  return { suma, deposito, moneda: monedaDep, cuadra, ajusteNavidadVip, montos: cuentas.map(c => c.enMoneda) };
}
// Si el cliente avisa que todavia va a pasar la cuenta ("ya te paso la cuenta"), se descarta
// cualquier cuenta vieja guardada para no aprobar una operacion con datos equivocados.
function diceQueYaPasaCuenta(t){
  const x = String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ' ');
  return /\b(ya|ahorita|ahora|enseguida|en\s+un\s+momento|en\s+seguida|luego|mas\s+tarde|despues)\s+(te|les)?\s*(paso|mando|envio|doy|escribo)\s+(la|las|los)?\s*(cuenta|cuentas|datos)\b/.test(x);
}
if (!cuentasAhora.length && diceQueYaPasaCuenta(textoAhora)) {
  cuentaGuardada = [];
}
let depuradas = depurarCuentas(cuentaGuardada.concat(cuentasAhora));
let cuadre = cuadreDe(depuradas.cuentas);
// Dos o mas envios distintos a la MISMA cuenta (ej. $35 VIP + $60 con depositos $36 + $60 = $96):
// si al depurar por numero de cuenta no cuadra, probamos conservando todos los envios con monto.
// Si mando 1 solo deposito y pego la MISMA cuenta con el MISMO monto 2 veces sin aclarar, le preguntamos primero.
let pedirConfirmarRepetida = null, repetidaOk = false;
if (cuadre && !cuadre.cuadra){
  const todas = depurarCuentas(cuentaGuardada.concat(cuentasAhora), true);
  if (todas.cuentas.length > depuradas.cuentas.length){
    const cTodas = cuadreDe(todas.cuentas);
    if (cTodas && cTodas.cuadra){
      let montoRep = null;
      const porClave = {};
      for (const c of todas.cuentas){
        if (!c.clave || c.monto === null) continue;
        const prev = porClave[c.clave];
        if (prev && prev.some(m => Math.abs(m - c.monto) < 0.01)) { montoRep = c.monto; break; }
        (porClave[c.clave] = prev || []).push(c.monto);
      }
      const textoNormRep = String(textoAhora || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ' ');
      const aclaroMisma = /\b(misma\s+cuenta|dos\s+(envios|depositos|transferencias)|ambos\s+a\s+la\s+misma|los\s+dos\s+a\s+la\s+misma)\b/.test(textoNormRep);
      const yaPreguntoRep = !!(op.confirmarRepetida && vigente(op.confirmarRepetida));
      const confirmoRep = (op.repetidaOk && !cuentasAhora.length) || aclaroMisma || (yaPreguntoRep && !cuentasAhora.length && (esAfirmacion(textoAhora) || /\b(si|sip|correcto|exacto|confirmo|afirmativo|claro|asi\s+es|van\s+los\s+dos)\b/.test(textoNormRep)));
      if (capturasOp.length === 1 && montoRep !== null && !confirmoRep){
        pedirConfirmarRepetida = { monto: montoRep, mensajes: todas.mensajes, moneda: cTodas.moneda };
      } else {
        depuradas = todas; cuadre = cTodas; repetidaOk = capturasOp.length === 1 && montoRep !== null;
      }
    }
  }
}
// Ya se le dijo que no cuadraba y ahora manda las cuentas de nuevo: si las que manda AHORA, solas,
// dan lo mismo que el deposito, son las buenas y reemplazan a las de antes (ej. tenia dos cuentas
// de $10 y $5 con un deposito de $10, y ahora manda solo la de $10).
if (cuadre && !cuadre.cuadra && op.noCuadra && cuentasAhora.length){
  const soloNuevas = depurarCuentas(cuentasAhora);
  const c2 = cuadreDe(soloNuevas.cuentas);
  if (c2 && c2.cuadra){ depuradas = soloNuevas; cuadre = c2; }
}
const cuentasOp = depuradas.mensajes;

// ---------- ¿las cuentas traen el monto? (pedido de Kelvin, 21/11) ----------
// Con VARIAS cuentas, cada una tiene que decir cuanto va: si a alguna le falta, NO se pasa a transferir y
// se le pide al cliente que se lo coloque y las vuelva a mandar. Con UNA sola cuenta sin monto se usa el
// del deposito (va en la cabecera); solo si tampoco se pudo leer el de la captura, se le pide.
const cuentasDep = depuradas.cuentas;
const sinMonto = cuentasDep.filter(c => c.monto === null).length;
const faltaMonto = cuentasDep.length > 1 ? sinMonto > 0 : (cuentasDep.length === 1 && sinMonto === 1 && montoDeposito === null);

// ===== EL CLIENTE CORRIGE LA CUENTA DE UN ENVIO QUE YA PASO (30/12, Kelvin) =====
// Una clienta borro su pago movil, mando la cuenta buena 5 minutos despues, y el bot le pidio "la captura" como si fuera otro envio.
//   - borro la cuenta ("Grupos de Operadoras" dejo la marca op.corregir con la fila de Supabase): lo que mande ahora es la correccion.
//   - no la borro, pero manda otra cuenta a los pocos minutos y todavia no se ha pagado: se le pregunta si es para corregir.
// Si mientras tanto ya se pago, NO se pasa otra cuenta al grupo (se pagaria dos veces): lo revisa un asesor.
const MINUTOS_CORRIGE = 30, HORAS_PREGUNTA_CORREGIR = 2;
const filaViva = r => !!r && (r.estado === 'en_proceso' || r.estado === 'en_espera');
const buscaFila = id => historial.find(r => String(r.id) === String(id)) || null;
const corrigeFila = r => {
  const c = listaDe(r.cuentas)[0] || {}, nombre = String(r.nombre_cliente || 'Cliente');
  return { fila: r.id, espera: r.estado === 'en_espera', publicacion: String(listaDe(r.id_msgs_grupo)[0] || ''), nombre, cabecera: nombre + (typeof c.monto === 'number' ? ' - $' + fmtMonto(c.monto) : ''),
           idCaptura: String(r.id_msg_captura || ''), nota: '', datos: String(c.texto || ''), grupo: String(c.grupo || ''),
           // (30/12) si va por el grupo de un pais: cual es, y los montos que el bot le puso debajo (se repiten en la correccion)
           pais: String(c.pais || ''), grupoPais: String(c.grupoPais || ''), montoViejo: typeof c.monto === 'number' ? c.monto : null, esperaMoneda: c.esperaMoneda || null,
           cola: (c.texto && String(c.textoPais || '').indexOf(c.texto) !== -1) ? String(c.textoPais).split(c.texto).pop() : '' };
};
let refCorrige = corregir, textoCorrige = cuentasAhora, yaSePago = false;
if (corregir && corregir.fila){
  const r = buscaFila(corregir.fila);
  if (r && filaViva(r)) refCorrige = Object.assign(corrigeFila(r), { ts: corregir.ts, hasta: corregir.hasta, borrada: true }, corregir.grupo ? { grupo: corregir.grupo } : {});
  else if (r) yaSePago = true;
}
const pregCorrige = (!corregir && op.pregCorrige && vigente(op.pregCorrige) && sinBorrar(op.pregCorrige.mensajes).length) ? op.pregCorrige : null;
const llanoAhora = String(textoAhora || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const diceCorrige = /\b(corr[ei][gj]\w*|equivo\w*|(cuenta|esa|esta|la|datos?) (es la |son los )?(correct[oa]s?|buen[oa]s?)|cambi(a|ar|ame|o|e|en) (de |la |esa )?cuenta|(esa|esta|la otra) no (es|era|va))\b/.test(llanoAhora);
const diceOtroEnvio = /\b(otro|otra|nuevo|nueva|aparte|distint[oa])\b/.test(llanoAhora) || /^\W*no\b/.test(llanoAhora);
const diceSi = (esAfirmacion(textoAhora) || (/^\W*(si|sip|claro|correcto|exacto|asi es)\b/.test(llanoAhora) && !/[?¿]/.test(llanoAhora) && llanoAhora.trim().split(/\s+/).length <= 5)) && !diceOtroEnvio;
let candidata = null;
if (!corregir && (!base.modo || base.modo === 'detal') && cuentasAhora.length && !capturasOp.length){
  const cuentasNuevas = depurarCuentas(cuentasAhora).cuentas;
  const u = historial.find(r => r.estado !== 'cancelada' && r.estado !== 'repetida');
  if (cuentasNuevas.length === 1 && u && (ahora - (Date.parse(u.creado) || 0)) <= MINUTOS_CORRIGE * 60000){
    const vivas = historial.filter(r => filaViva(r) && (u.id_msg_captura ? r.id_msg_captura === u.id_msg_captura : r.id === u.id));
    const montoDe1 = r => (listaDe(r.cuentas)[0] || {}).monto;
    const mismoMonto = vivas.filter(r => cuentasNuevas[0].monto !== null && montoDe1(r) === cuentasNuevas[0].monto);
    candidata = vivas.length === 1 ? vivas[0] : (mismoMonto.length === 1 ? mismoMonto[0] : null);      // con varias cuentas y sin saber cual, sigue como siempre
    // La misma captura con la misma cuenta es que la volvio a mandar: sigue siendo 'repetido'.
    if (candidata && todasRepetidas && datosDe(cuentasAhora.map(m => m.texto).join('\n')).sort().join('|') === datosDe(corrigeFila(candidata).datos).sort().join('|')) candidata = null;
  }
}
let contestoOtroEnvio = false;
let estado = 'nada';
// Los datos corregidos que pidio la operadora (o que el cliente borro): sin captura de por medio (si manda otra captura, es otra operacion).
if (corregir && cuentasAhora.length && !capturasOp.length) estado = yaSePago ? 'correccion_tarde' : 'correccion';
else if (candidata && diceCorrige){ estado = 'correccion'; refCorrige = corrigeFila(candidata); }
else if (candidata) estado = 'confirmar_correccion';
else if (pregCorrige && !cuentasAhora.length && !capturasOp.length && (diceCorrige || diceSi)){
  const r = buscaFila(pregCorrige.fila);
  textoCorrige = sinBorrar(pregCorrige.mensajes);
  if (r && filaViva(r)){ estado = 'correccion'; refCorrige = corrigeFila(r); } else estado = 'correccion_tarde';
}
else if (pregCorrige && !cuentasAhora.length && !capturasOp.length && diceOtroEnvio && cuentasOp.length){ estado = 'falta_captura'; contestoOtroEnvio = true; }
else if (todasRepetidas) estado = 'repetido';
else if (capturasOp.length && pedirConfirmarRepetida) estado = 'confirmar_repetida';
else if (capturasOp.length && cuentasOp.length) estado = faltaMonto ? 'falta_monto' : ((cuadre && !cuadre.cuadra) ? 'no_cuadra' : 'completo');
else if (capturasOp.length && propuestaNueva) estado = 'confirmar_cuenta';
else if (capturasOp.length) estado = 'falta_cuenta';
else if (cuentasAhora.length) estado = 'falta_captura';

// ===== DETAL A GRUPOS DE PAIS (17/12, Kelvin): ¿DE QUE PAIS ES CADA CUENTA? =====
// Las cuentas de Colombia, Peru, Chile... ya no van a transferir sino al grupo de su pais (ver detal_paises.js; la captura
// sigue yendo a transferir). Si el pais NO es seguro (un banco que esta en varios paises, o nada que lo diga), la operacion
// NO se pasa: se le pregunta al cliente "¿Ese envío es para X?" y queda guardada hasta que conteste (como cuando falta el
// monto). Si todas las opciones van a transferir de todos modos (ej. Venezuela o Zelle), no se le pregunta nada.
__DESTINO_DETAL__
let paisConfirmado = '', preguntaPaisNueva = null, notaPais = '';
const pregPaisVieja = (op.paisPregunta && vigente(op.paisPregunta) && Array.isArray(op.paisPregunta.opciones)) ? op.paisPregunta : null;
if (estado === 'completo'){
  let duda = null;
  try {
    const bloquesPais = [];
    for (const m of cuentasOp){
      const t = limpiarNotasBot(m && m.texto);
      if (!t) continue;
      for (const bloque of cuentasDelMensaje(t)) bloquesPais.push({ bloque, textoMensaje: t });
    }
    if (!bloquesPais.length){
      const todo = cuentasOp.map(m => limpiarNotasBot(m && m.texto)).filter(Boolean).join('\n\n');
      if (todo) bloquesPais.push({ bloque: todo, textoMensaje: '' });
    }
    duda = DESTINO_DETAL.dudaDePais(bloquesPais);
  } catch(e){ duda = null; }      // (si algo falla aqui, sigue como siempre: lo que no es seguro va a transferir)
  if (duda){
    const resp = pregPaisVieja ? DESTINO_DETAL.respuestaPais(textoAhora, pregPaisVieja.opciones) : null;
    const paisYa = (op.paisOk && vigente(op.paisOk) && !cuentasAhora.length) ? String(op.paisOk.pais || '') : '';      // ya lo dijo, y faltaba la frase del voucher
    if (resp && resp.pais) paisConfirmado = resp.pais;
    else if (paisYa) paisConfirmado = paisYa;
    else {
      estado = 'confirmar_pais';
      const dijoNo = !!(resp && (resp.no || resp.duda)) || !!(pregPaisVieja && pregPaisVieja.dijoNo);
      const pregunta = DESTINO_DETAL.preguntaPais(duda.opciones, duda.varias, dijoNo);
      preguntaPaisNueva = { opciones: duda.opciones, varias: duda.varias, dijoNo, ts: pregPaisVieja ? pregPaisVieja.ts : ahora, hasta: venceEn(ahora) };
      const envio = duda.varias ? 'cada envio' : 'el envio';
      notaPais = (!pregPaisVieja || (resp && (resp.no || resp.duda)))
        ? 'ya tengo la captura del deposito y la cuenta destino, pero NO se a que pais va ' + envio + '. NO se procesa todavia. Responde SOLO: "' + pregunta + '"'
        : 'todavia no se a que pais va ' + envio + ' y NO se procesa hasta saberlo. Si pregunto otra cosa, respondelo; y al final preguntale corto: "' + pregunta + '"';
    }
  }
}

// ===== EFECTIVO EN VENEZUELA: ¿EN QUE CIUDAD? (31/12, Kelvin; efectivo_ciudad_jk.js) =====
// Si no la dijo, se le pregunta antes de pasar el pedido (queda guardado, igual que cuando falta el pais). La que conteste se agrega a los datos.
let preguntaCiudadNueva = null;
if (estado === 'completo' && (!base.modo || base.modo === 'detal')) try {
  const pregCiudad = op.ciudadPregunta && vigente(op.ciudadPregunta) ? op.ciudadPregunta : null;
  const llanoC = String(textoAhora || '').trim();
  let dijo = DESTINO_DETAL.ciudadEfectivo(textoAhora);
  // Una ciudad que no esta en la lista vale tal cual si solo escribio eso ("Sabaneta").
  if (!dijo && pregCiudad && !cuentasAhora.length && /^[a-záéíóúñü .,]{3,40}$/i.test(llanoC) && !/\b(no|si|ok|oki|okey|dale|listo|gracias|hola|buen\w*|ya|espera\w*|un|momento|favor|que|cual|cuando|cuanto|efectivo|venezuela|ahora|ahorita|aqui|mismo|igual)\b/i.test(llanoC.normalize('NFD').replace(/[\u0300-\u036f]/g, ''))) dijo = llanoC.replace(/^(?:en|es en|para|a)\s+/i, '').replace(/[.,\s]+$/, '');
  let sinCiudad = false;
  cuentasOp.forEach((m, i) => {
    const t = limpiarNotasBot(m && m.texto);
    if (!t) return;
    for (const b of cuentasDelMensaje(t)){
      const d = DESTINO_DETAL.destinoDeCuenta(b, t, '');
      if (d.indexOf('EFECTIVO|') !== 0 || DESTINO_DETAL.ciudadEfectivo(b)) continue;
      const c = d.slice(9) || dijo;
      if (!c){ sinCiudad = true; continue; }
      const L = b.split('\n'), k = L.findIndex(l => l.replace(/\D/g, '').length >= 7), nuevo = L.slice(0, k + 1).concat('Ciudad: ' + c, L.slice(k + 1)).join('\n');
      // El bloque sale sin la charla de alrededor: si no esta tal cual en el mensaje, la ciudad va debajo de su renglon del telefono.
      const texto = m.texto.indexOf(b) !== -1 ? m.texto.replace(b, () => nuevo) : k !== -1 ? m.texto.replace(L[k], () => L[k] + '\nCiudad: ' + c) : m.texto + '\nCiudad: ' + c;
      m = cuentasOp[i] = Object.assign({}, m, { texto });
    }
  });
  if (sinCiudad){
    estado = 'confirmar_pais';
    const pregunta = '¿En qué ciudad de Venezuela van a recibir el efectivo? 🙏';
    preguntaCiudadNueva = { ts: pregCiudad ? pregCiudad.ts : ahora, hasta: venceEn(ahora) };
    notaPais = !pregCiudad ? 'ya tengo la captura del deposito y los datos de quien recibe el efectivo, pero NO dijo la CIUDAD. NO se procesa todavia. Responde SOLO: "Ya tengo tu comprobante 👍 ' + pregunta + '"'
      : 'todavia no se en que ciudad reciben el efectivo y NO se procesa hasta saberlo. Si pregunto otra cosa, respondelo; y al final preguntale corto: "' + pregunta + '"';
  }
} catch(e){}

const NOTA = {
  completo:      'ya tengo la captura del deposito y la cuenta destino de este cliente; se pasaron a operaciones. Responde SOLO: "Listo, recibido! Procesamos tu remesa enseguida ✅"',
  falta_cuenta:  nuevas.length
    ? 'ya tengo la captura del deposito pero todavia NO tengo la cuenta destino. Si el cliente ademas pregunto otra cosa (cuenta para depositar, tasa, etc.), respondelo primero y al final confirma corto que recibiste el comprobante y pides la cuenta destino. Si NO pregunto otra cosa, responde SOLO: "Recibi tu comprobante! 🙌 Pasame la cuenta destino (banco, numero y titular)"'
    : 'ya tengo una captura de deposito guardada de antes pero todavia NO tengo la cuenta destino. Si el cliente pregunto otra cosa (cuenta para depositar, tasa, etc.), responde su pregunta normalmente (NO digas "Recibi tu comprobante" ni ignores su pregunta). Solo si viene siguiendo esa operacion o no pregunto nada aparte, recuerdale corto pasar la cuenta destino (banco, numero y titular).',
  falta_captura: 'el cliente ya paso la cuenta destino pero todavia NO mando la captura del deposito. Si pregunto algo, respondelo; y pidele corto: "Recibi los datos de la cuenta 👍 Cuando hagas el deposito, enviame la captura"',
  repetido:      'esa captura es de un deposito que YA se habia recibido y pasado a operaciones: esta repetida. NO la proceses de nuevo. Responde SOLO: "Ese deposito ya lo recibi, esta repetido 👍 Si es un deposito distinto, avisame"'
};
// Los datos corregidos de la cuenta que la operadora pidio verificar: van a transferir (ver "Preparar Correccion").
NOTA.correccion = 'el cliente mando los datos corregidos de la cuenta que la operadora pidio verificar; ya se le pasaron a la operadora. '
  + 'Responde SOLO: "Listo, recibido ✅ Ya se lo pasé a la operadora con los datos corregidos."';
if (estado === 'correccion' && !(refCorrige && refCorrige.nota)) NOTA.correccion = 'el cliente mando la cuenta corregida de su envio; ya se cambio. Responde SOLO: "'
  + (refCorrige && refCorrige.espera ? 'Listo, recibido ✅ Tu envío queda con la cuenta corregida."' : 'Listo, recibido ✅ Ya le pasé la cuenta corregida a la operadora."');
NOTA.correccion_tarde = 'el cliente quiere cambiar la cuenta, pero ese envio YA se pago a la cuenta anterior. NO se vuelve a pagar: lo revisa un asesor. '
  + 'Responde SOLO: "Ese envío ya salió a la cuenta anterior 🙏 Un asesor lo revisa y te escribe en unos minutos."';
const PREGUNTA_CORRIGE = '¿Esta cuenta es para corregir la del envío que me acabas de pasar? Respóndeme *sí*. Si es para otro envío, mándame la captura del depósito 👍';
NOTA.confirmar_correccion = 'el cliente mando otra cuenta a los pocos minutos de su envio, que todavia no se ha pagado. NO digas que ya se cambio ni que se procesa. Responde SOLO: "' + PREGUNTA_CORRIGE + '"';
if (contestoOtroEnvio) NOTA.falta_captura = 'el cliente aclaro que la cuenta que mando es para OTRO envio y falta la captura de ese deposito. Si pregunto algo, respondelo; y dile corto: "Perfecto 👍 Entonces envíame la captura del depósito de ese envío"';
if (pregCorrige) NOTA.nada = 'el cliente mando otra cuenta y todavia no aclara si es para corregir la de su envio o para otro envio. Si pregunto otra cosa, respondelo; y al final preguntale corto: "' + PREGUNTA_CORRIGE + '"';
// Todavia no los corrige: si pregunta, que sepa que hay que revisar.
if (corregir && corregir.fila) NOTA.nada = 'el cliente borro los datos de la cuenta de su envio y ese envio esta detenido hasta que los mande. Si pregunto otra cosa, respondelo; '
  + 'y pidele corto: "Pásame de nuevo los datos de la cuenta (banco, número, titular y cédula), porfa 🙏". Si dice que la que borro estaba bien, que la mande otra vez.';
else if (corregir) NOTA.nada = 'la operadora pidio verificar los datos de una cuenta de este cliente (indico: "' + String(corregir.nota || 'verificar datos') + '") '
  + 'y todavia no los manda corregidos. Si pregunta que esta mal o que tiene que hacer, dile corto que revise bien los datos de esa cuenta '
  + '(banco, numero de cuenta o telefono, titular y cedula) y te los mande corregidos. Si escribe otra cosa, respondele normal.';
if (propuestaNueva) NOTA.confirmar_cuenta = 'el cliente quiere usar la misma cuenta destino de la vez pasada. Responde SOLO esto, con la cuenta copiada tal cual: "¿Te lo envío a esta cuenta? 👇\n\n' + propuestaNueva.mensajes[0].texto + '\n\nResponde *sí* para confirmar"';
if (notaPais) NOTA.confirmar_pais = notaPais;
if (estado === 'falta_monto'){
  const varias = cuentasDep.length > 1;
  NOTA.falta_monto = cuentasAhora.length
    ? ('ya tengo la captura y ' + (varias ? ('las cuentas, pero ' + (sinMonto === 1 ? 'a una de las cuentas le falta el monto' : 'a ' + sinMonto + ' cuentas les falta el monto') + ' (cuanto va a cada una)')
                                          : 'la cuenta, pero no trae el monto y no pude leer el monto de la captura')
       + '. NO se procesa todavia. Responde SOLO: "' + (varias ? 'Disculpa, veo que tus datos no traen el monto de cada cuenta 🙏 Colócale a cada una cuánto va y envíamelas de nuevo, por favor'
                                                            : 'Disculpa, veo que tus datos no traen el monto 🙏 Colócale el monto y envíamelos de nuevo, por favor') + '"')
    : ('todavia falta el monto de ' + (varias ? 'cada cuenta' : 'la cuenta') + ' para procesar su remesa. Si pregunto otra cosa, respondelo; y recuerdale corto que le coloque el monto '
       + (varias ? 'a cada cuenta' : 'a la cuenta') + ' y la vuelva a mandar.');
}
// ===== EL DEPOSITO NO CUADRA CON LAS CUENTAS (pedido de Kelvin, 23/11) =====
// No se procesa: se le dice cuanto deposito y cuanto suman las cuentas, y se le pide que confirme.
//   - corrige (las cuentas con el monto bueno, solo las que van, o la otra captura) -> se procesa sola
//   - dice "si" y deposito de MENOS -> se le pide la captura del otro deposito
//   - dice "si" y deposito de MAS (o ya se le pidio la otra captura) -> un asesor lo revisa, y se deja
//     un aviso en el grupo de transferir (NO se transfiere)
// Por su cuenta, el workflow "Avisar deposito que no cuadra" le recuerda al cliente a los 5 minutos y
// avisa al grupo de avisos a los 10 (si no lo arreglo ni se paso a un asesor). La marca 'paso' dice en
// que va: preguntado | pidio_captura | escalado.
const noCuadraViejo = (op.noCuadra && typeof op.noCuadra.ts === 'number') ? op.noCuadra : null;
function confirmaMontos(t){
  t = String(t || '');
  if (!t.trim() || /[?¿]/.test(t)) return false;
  const w = palabrasDe(t);
  if (!w.length || w.indexOf('no') !== -1) return false;
  if (esAfirmacion(t)) return true;
  if (['si','sip','correcto','correcta','exacto','exacta','confirmo','confirmado','confirmada','afirmativo','claro'].indexOf(w[0]) !== -1) return true;
  return /(^| )(esta bien|estan bien|asi esta bien|asi es|es asi|son correctos|es correcto|esta correcto|estan correctos|todo bien|son esos|ese es|esos son)( |$)/.test(w.join(' '));
}
let pasoNoCuadra = '', escalarAhora = false;
if (estado === 'confirmar_repetida' && pedirConfirmarRepetida){
  const montoRepTxt = montoTexto(pedirConfirmarRepetida.monto, pedirConfirmarRepetida.moneda);
  NOTA.confirmar_repetida = 'el cliente mando un deposito pero pego la misma cuenta dos veces por ' + montoRepTxt
    + '. NO se procesa todavia. Responde SOLO: "Veo que mandaste la misma cuenta dos veces por ' + montoRepTxt
    + ' 🙏 ¿Van los dos envíos a esa misma cuenta o te faltó pasar la otra?"';
}
if (estado === 'no_cuadra'){
  const mon = cuadre.moneda;
  const dep = montoTexto(cuadre.deposito, mon), suma = montoTexto(cuadre.suma, mon);
  const varias = cuentasDep.length > 1;
  const dicen = varias ? ('las cuentas suman ' + suma) : ('la cuenta dice ' + suma);
  const lasCuentas = varias ? 'las cuentas' : 'la cuenta';
  const faltaPlata = cuadre.deposito < cuadre.suma;
  const faltaAsignar = !faltaPlata ? montoTexto(Math.round((cuadre.deposito - cuadre.suma) * 100) / 100, mon) : '';
  const antes = noCuadraViejo ? (noCuadraViejo.paso || 'preguntado') : '';
  if (nuevas.length || cuentasAhora.length){
    pasoNoCuadra = (antes === 'escalado') ? 'escalado' : 'preguntado';
    if (!faltaPlata){
      NOTA.no_cuadra = varias
        ? ('el cliente esta pasando varias cuentas para su deposito de ' + dep + ': ya lleva ' + suma + ' y le faltan ' + faltaAsignar
           + ' por asignar. NO se procesa hasta completar. Responde SOLO: "Recibida 👍 Llevas ' + suma + ' de ' + dep
           + ', te faltan ' + faltaAsignar + '."')
        : ('el cliente mando una cuenta por ' + suma + ' para su deposito de ' + dep + ': le faltan ' + faltaAsignar
           + ' por asignar (puede estar pasando varias cuentas por partes). NO se procesa hasta completar. Responde SOLO: "Recibida ('
           + suma + ') 👍 Te faltan ' + faltaAsignar + ' de ' + dep + ', pásame las demás porfa."');
    } else {
      NOTA.no_cuadra = 'el deposito es de ' + dep + ' pero ' + dicen + ': NO cuadra y NO se procesa todavia. Responde SOLO: "Disculpa, tu depósito es de '
        + dep + ' pero ' + dicen + ' 🙏 ¿Me confirmas los montos? Si alguno está mal, envíame ' + lasCuentas + ' con el monto correcto."';
    }
  } else if (antes !== 'escalado' && confirmaMontos(textoAhora)){
    if (faltaPlata && antes !== 'pidio_captura'){
      pasoNoCuadra = 'pidio_captura';
      NOTA.no_cuadra = 'el cliente confirmo que ' + lasCuentas + ' estan bien (' + suma + '), pero el deposito es de ' + dep + ': falta otro deposito. NO se procesa todavia. '
        + 'Responde SOLO: "Perfecto 👍 Entonces envíame la captura del otro depósito para poder procesar tu operación."';
    } else {
      pasoNoCuadra = 'escalado'; escalarAhora = true;
      NOTA.no_cuadra = 'el cliente dice que esta bien asi aunque el deposito (' + dep + ') no cuadra con ' + lasCuentas + ' (' + suma + '). NO se procesa: lo revisa un asesor. '
        + 'Responde SOLO: "Listo 👍 Un asesor lo revisa y te escribe en unos minutos."';
    }
  } else if (antes === 'escalado'){
    pasoNoCuadra = 'escalado';
    NOTA.no_cuadra = 'esta operacion la esta revisando un asesor: el deposito (' + dep + ') no cuadra con ' + lasCuentas + ' (' + suma + ') y NO se procesa. '
      + 'Si pregunto otra cosa, respondelo; si pregunta por su operacion, dile corto que un asesor la esta revisando y le escribe pronto.';
  } else if (antes === 'pidio_captura'){
    pasoNoCuadra = 'pidio_captura';
    NOTA.no_cuadra = 'todavia falta la captura del otro deposito (el deposito es de ' + dep + ' y ' + dicen + '); NO se procesa todavia. '
      + 'Si pregunto otra cosa, respondelo; y recuerdale corto que envie la captura del otro deposito para poder procesar.';
  } else {
    pasoNoCuadra = 'preguntado';
    NOTA.no_cuadra = !faltaPlata
      ? ('todavia faltan ' + faltaAsignar + ' por asignar del deposito de ' + dep + ' (lleva ' + suma + '), y NO se procesa hasta completar. Si pregunto otra cosa, respondelo; '
         + 'y recuerdale corto que te pase la(s) cuenta(s) que falte(n) por ' + faltaAsignar + ' (o que te avise si el monto era otro).')
      : ('todavia NO cuadra: el deposito es de ' + dep + ' y ' + dicen + ', y NO se procesa hasta que cuadre. Si pregunto otra cosa, respondelo; '
         + 'y recuerdale corto que confirme los montos de ' + lasCuentas + ' o le mande ' + lasCuentas + ' con el monto correcto.');
  }
}
// ===== EL PAPEL DEL DEPOSITO SIN LA FRASE (29/12, Kelvin) =====
// Un deposito en efectivo tiene que traer escrita a mano la frase (frase_voucher_jk.js). Si no la trae, el pedido se FRENA hasta que mande la
// foto con la frase; a los 15 minutos, "Avisar deposito que no cuadra" (modo 'frase') avisa al grupo de avisos.
const sinFrase = capturasOp.filter(faltaLaFrase);
const fraseVieja = (op.faltaFrase && vigente(op.faltaFrase)) ? op.faltaFrase : null;
if (estado === 'completo' && sinFrase.length) estado = 'falta_frase';
const otraFotoSinFrase = capturas.some(c => c.clase === 'guardada' && faltaLaFrase(c));
const nuevaSinFrase = nuevas.some(faltaLaFrase);
const pideFrase = sinFrase.length > 0 && (estado === 'falta_frase' ? (nuevaSinFrase || otraFotoSinFrase || !fraseVieja || cuentasAhora.length > 0)
                                                                   : (estado === 'falta_cuenta' && (nuevaSinFrase || otraFotoSinFrase)));
const elVoucher = sinFrase.length > 1 ? 'cada voucher' : 'el voucher', laFoto = sinFrase.length > 1 ? 'mándame las fotos' : 'mándame la foto';
const recordarFrase = 'Solo falta la foto del voucher con la frase escrita, así tal cual: ' + PIDE_FRASE_JK;
if (estado === 'falta_frase'){
  const frase = otraFotoSinFrase ? 'En esta foto todavía no veo la frase 🙏 Escríbela a mano en ' + elVoucher + ', así tal cual, y ' + laFoto + ' de nuevo para procesar tu remesa: ' + PIDE_FRASE_JK
    : (nuevaSinFrase || !fraseVieja) ? 'Por favor, escribe esto en ' + elVoucher + ', así tal cual, y ' + laFoto + ' de nuevo para procesar tu remesa: ' + PIDE_FRASE_JK
    : 'Ya tengo la cuenta 👍 ' + recordarFrase;
  NOTA.falta_frase = pideFrase
    ? 'ya tengo la captura y la cuenta destino, pero el papel del deposito NO trae escrita la frase obligatoria: NO se procesa todavia. Responde SOLO: "' + frase + '"'
    : 'el pedido esta frenado hasta que el cliente mande la foto del papel del deposito con la frase escrita a mano (' + PIDE_FRASE_JK + '). NUNCA digas que ya se procesa. '
      + 'Si pregunto otra cosa, respondelo; y recuerdale corto que la escriba y mande la foto. Si dice que no puede o que ya no tiene el papel, dile: "Un asesor lo revisa y te escribe en unos minutos 🙏"';
}
// Efectivo en el local (23/12, Kelvin): antes de aprobar y pasar a transferir, se pide confirmacion
// por emoji en el grupo TRANSFERIR Y DEPO JK (cualquier emoji aprueba, ❌ cancela).
const efectivoCap = capturasOp.find(c => c && (c.esEfectivo || /^Efectivo \(/i.test(String(c.banco || ''))));
const efectivoPersona = efectivoCap ? (efectivoCap.efectivoPersona || String(efectivoCap.destino || '').trim() || 'el equipo') : '';
if (estado === 'completo' && efectivoCap) {
  estado = 'confirmar_efectivo';
  NOTA.confirmar_efectivo = hor.abierto
    ? ('el cliente indico que dejo efectivo en el local con ' + efectivoPersona + ' y ya paso la cuenta destino; el bot mando una solicitud de confirmacion al equipo. Responde SOLO: "Listo, ya confirmo con ' + efectivoPersona + ' y procesamos tu remesa enseguida 👍"')
    : ('el cliente indico que dejo efectivo en el local con ' + efectivoPersona + ' y ya paso la cuenta destino, pero estamos CERRADOS. Responde SOLO: "Listo, ya confirmo con ' + efectivoPersona + ' 👍 Se procesa ' + hor.cuandoAbre + '"');
}
// Fuera de horario la operacion completa NO se pasa a transferir: queda 'en_espera' (ver "Armar
// Filas Noche") y se publica al abrir. Al cliente solo se le dice que se recibio y cuando se procesa.
const enEspera = (estado === 'completo') && !hor.abierto;
if (estado === 'completo' && cuadre && cuadre.ajusteNavidadVip) {
  const depComp = montoTexto(cuadre.deposito, cuadre.moneda);
  NOTA.completo = enEspera
    ? 'ya tengo la captura y la cuenta destino (el cliente escribio VIP restando $1 por costumbre, pero con la Tasa Especial Navidena no hay comision VIP asi que pasa por el monto completo del deposito) y estamos CERRADOS. Responde SOLO: "Recibido ✅ Te lo pasamos por los ' + depComp + ' completos con la Tasa Especial Navideña (sin comisión VIP) 🎄 Se procesa ' + hor.cuandoAbre + '"'
    : 'ya tengo la captura y la cuenta destino (el cliente escribio VIP restando $1 por costumbre, pero con la Tasa Especial Navidena no hay comision VIP asi que se pasa por el monto completo del deposito). Responde SOLO: "Listo, recibido ✅ Te lo pasamos por los ' + depComp + ' completos con la Tasa Especial Navideña (sin comisión VIP) 🎄"';
} else if (enEspera) NOTA.completo = 'ya tengo la captura del deposito y la cuenta destino de este cliente, pero estamos CERRADOS: la operacion queda guardada y se pasa a operaciones al abrir. Responde SOLO: "Recibido ✅ Se procesa ' + hor.cuandoAbre + '"';
if (pideMisma && !propuestaNueva) NOTA.falta_cuenta = 'el cliente pidio usar la misma cuenta de la vez pasada, pero no la tengo registrada (o la vez pasada fueron varias cuentas). Responde SOLO: "Recibí tu comprobante! 🙌 Pásame los datos de la cuenta destino porfa (banco, número, titular y cédula)"';
else if (estado === 'falta_cuenta' && pareceCuenta(textoAhora)) NOTA.falta_cuenta = 'ya tengo la captura del deposito, pero el cliente mando datos INCOMPLETOS (falta el numero de cuenta de 20 digitos o el telefono de pago movil). NO se aprueba todavia. Responde SOLO: "Recibí tu comprobante! 🙌 Te faltó el número de cuenta o teléfono de pago móvil, pásame los datos completos porfa."';
// Regla Zelle: si el comprobante es de Zelle y NO trae nombre y apellido del titular que envia, pedirlo siempre.
const esCapturaZelle = c => /\bzelle\b/i.test(String((c && c.texto) || '') + ' ' + String((c && c.banco) || ''));
const tieneRemitenteZelle = () => {
  if (capturasOp.some(c => { const rem = campoDe(c.texto, 'remitente|enviado por|envia|from'); return !!rem && rem.split(/\s+/).length >= 2; })) return true;
  if (/(?:env[ií]a|enviad[oa]\s+por|de\s+parte\s+de|titular\s+(?:de\s+la\s+cuenta\s+)?(?:que\s+env[ií]a|del\s+zelle|zelle)|zelle\s+de|a\s+nombre\s+de|sale\s+de|desde\s+la\s+cuenta\s+de)\s*[:\-]?\s*[a-záéíóúñ]{2,}\s+[a-záéíóúñ]{2,}/i.test(textoAhora)) return true;
  return false;
};
if (capturasOp.some(esCapturaZelle) && !tieneRemitenteZelle()){
  if (estado === 'falta_cuenta' && !(pideMisma && !propuestaNueva)) {
    NOTA.falta_cuenta = nuevas.length
      ? 'ya tengo la captura del deposito de Zelle pero todavia NO tengo la cuenta destino ni el nombre del titular que envia el Zelle. Si el cliente ademas pregunto otra cosa, respondelo primero y al final pidele esos datos. Si NO pregunto otra cosa, responde SOLO: "Recibí tu comprobante de Zelle! 🙌 Pásame el nombre y apellido del titular de la cuenta desde donde enviaste y la cuenta destino (banco, número y titular)"'
      : 'ya tengo una captura de deposito de Zelle guardada de antes pero todavia NO tengo la cuenta destino ni el nombre del titular que envia el Zelle. Si el cliente pregunto otra cosa, responde su pregunta normalmente (NO digas "Recibí tu comprobante" ni ignores su pregunta). Solo si viene siguiendo esa operacion, recuerdale corto pasar el nombre del titular y la cuenta destino.';
  } else if (estado === 'completo') {
    NOTA.completo = enEspera
      ? 'ya tengo la captura del deposito de Zelle y la cuenta destino, pero estamos CERRADOS y falta el nombre del titular que envia el Zelle. Responde SOLO: "Recibido ✅ Se procesa ' + hor.cuandoAbre + '. Pásame porfa el nombre y apellido del titular de la cuenta desde donde enviaste el Zelle."'
      : 'ya tengo la captura del deposito de Zelle y la cuenta destino de este cliente; se pasaron a operaciones, pero falta el nombre del titular que envia el Zelle. Responde SOLO: "Listo, recibido! Procesamos tu remesa enseguida ✅ Pásame porfa el nombre y apellido del titular de la cuenta desde donde enviaste el Zelle."';
  }
}
// El papel llego sin la frase y todavia falta la cuenta: se le piden las dos cosas de una vez.
if (estado === 'falta_cuenta' && pideFrase) NOTA.falta_cuenta = 'ya tengo la foto del deposito, pero el papel NO trae escrita la frase obligatoria y falta la cuenta destino. '
  + 'Si el cliente ademas pregunto otra cosa, respondelo primero. Si NO pregunto otra cosa, responde SOLO: "Recibí tu comprobante! 🙌 Por favor, escribe esto en ' + elVoucher + ', así tal cual, y ' + laFoto + ' de nuevo para procesar tu remesa: '
  + PIDE_FRASE_JK + ' Pásame también la cuenta destino (banco, número, titular y cédula)"';
// ===== HOY NO HAY ESA MONEDA (31/12, Kelvin; espera_moneda_jk.js) =====
// El pedido pasa igual, pero al cliente no se le dice "procesamos enseguida": se le avisa que no hay y que se le escribe cuando haya.
const sinHoy = (!base.modo || base.modo === 'detal') && Array.isArray(base.sinMonedaHoy) ? base.sinMonedaHoy : [];
const efHoy = (!base.modo || base.modo === 'detal') && Array.isArray(base.efectivoHoy) ? base.efectivoHoy : [];
const sinDe = d => String(d || '').indexOf('EFECTIVO|') === 0 ? efectivoSinJK(efHoy, d.slice(9)) : buscaSinMonedaJK(sinHoy, d);
let sinMoneda = [], fraseEspera = '';
if (sinHoy.length || efHoy.some(apagadaJK)) try {
  if (estado === 'completo' || estado === 'confirmar_efectivo'){
    let destinos = [];
    for (const m of cuentasOp){
      const t = limpiarNotasBot(m && m.texto);
      for (const b of (t ? cuentasDelMensaje(t) : [])) destinos.push(DESTINO_DETAL.destinoDeCuenta(b, t, paisConfirmado));
    }
    if (!destinos.length) destinos = [DESTINO_DETAL.destinoDeCuenta(cuentasOp.map(m => limpiarNotasBot(m && m.texto)).filter(Boolean).join('\n\n'), '', paisConfirmado)];
    const esperan = destinos.map(sinDe).filter(Boolean);
    if (esperan.length){
      sinMoneda = esperan.filter((x, i, a) => a.findIndex(y => y.id === x.id) === i);
      const dePromo = estado === 'completo' && cuadre && cuadre.ajusteNavidadVip ? 'Te lo pasamos por los ' + montoTexto(cuadre.deposito, cuadre.moneda) + ' completos con la Tasa Especial Navideña (sin comisión VIP) 🎄 ' : '';
      const titularZelle = (NOTA[estado].match(/Pásame porfa el nombre y apellido del titular[^"]*/) || [''])[0];
      fraseEspera = (estado === 'confirmar_efectivo' ? 'Listo, ya confirmo con ' + efectivoPersona + ' 👍 ' : 'Recibido ✅ ') + dePromo + fraseEsperaJK(sinMoneda, destinos.length, esperan.length) + (titularZelle ? ' ' + titularZelle : '');
      NOTA[estado] = 'ya tengo el deposito y la cuenta destino de este cliente, pero HOY NO HAY ' + nombresTxtJK(sinMoneda).toUpperCase() + ': el envio queda anotado y sale cuando haya. '
        + 'NUNCA digas que ya se procesa ni cuando sale. Responde SOLO: "' + fraseEspera + '"';
    }
  } else if (estado === 'falta_cuenta' && nuevas.length && /"\s*$/.test(NOTA.falta_cuenta)){
    // Solo llego el deposito: si nombro el pais, o siempre envia al mismo, se le avisa de una vez.
    const nombra = DESTINO_DETAL.paisesNombrados(mensajes.map(m => textoDelCliente(String((m && m.texto) || ''))).join('\n')).filter(p => p !== 'Ecuador');
    const suyos = historial.filter(r => r.estado !== 'cancelada' && r.estado !== 'repetida').slice(0, 5)
      .map(r => { const c = listaDe(r.cuentas)[0] || {}; return DESTINO_DETAL.destinoDeCuenta(String(c.texto || ''), '', c.pais || ''); }).filter((x, i, a) => a.indexOf(x) === i);
    const cE = /\befectivo\b/i.test(textoAhora) ? DESTINO_DETAL.ciudadEfectivo(textoAhora) : '';
    const va = cE ? 'EFECTIVO|' + cE : nombra.length === 1 ? nombra[0] : (!nombra.length && suyos.length === 1 ? suyos[0] : ''), falta = sinDe(va);
    if (falta) NOTA.falta_cuenta = NOTA.falta_cuenta.replace(/"\s*$/, () => ' Si es para ' + (falta.filas ? falta.nombre : va) + ', en' + fraseEsperaJK([falta], 1, 1).slice(2) + '"');
  }
} catch(e){ sinMoneda = []; fraseEspera = ''; }
let notaIA = NOTA[estado] ? '\n\n[ESTADO DE LA OPERACION: ' + NOTA[estado] + ']' : '';

const huellaDeposito = c => ({ ref: c.ref || '', monto: (c.monto === undefined ? null : c.monto), huella: c.huella || '',
                                banco: c.banco || '', destino: c.destino || '', ts: ahora });
const nueva = { cuenta: null, capturas: [], hechos };
let textoAprobar = '', mensajesAprobar = [], idImagen = '', registro = null;
if (estado === 'completo' || estado === 'confirmar_efectivo'){
  textoAprobar = capturasOp.map(c => c.texto).join('\n') + '\n\n' + cuentasOp.map(m => m.texto).join('\n\n');
  mensajesAprobar = capturasOp.map(c => ({ id: c.id, texto: c.texto })).concat(cuentasOp);
  idImagen = (estado === 'confirmar_efectivo') ? '' : ((capturasOp[0] && capturasOp[0].id) || '');
  // Lo que se guarda en Supabase (ver "Armar Fila Supabase").
  registro = {
    capturas: capturasOp.map(c => ({ id: c.id || '', monto: (c.monto === undefined ? null : c.monto), moneda: monedaDeCaptura(c.texto), ref: c.ref || '', banco: c.banco || '',
                                     destino: c.destino || '', huella: c.huella || '', texto: String(c.texto || '') })),
    cuentas: cuentasOp.map(m => ({ id: m.id || '', texto: m.texto }))
  };
  // Se recuerdan TODAS las capturas de este deposito (tambien la segunda pantalla), para
  // reconocerlas si las vuelve a mandar.
  const recordar = capturasGuardadas.concat(capturas.filter(c => c.clase !== 'repetida'));
  nueva.hechos = hechos.concat(recordar.map(huellaDeposito));
} else if (estado === 'falta_cuenta' || estado === 'confirmar_cuenta' || estado === 'falta_monto' || estado === 'no_cuadra' || estado === 'confirmar_repetida' || estado === 'confirmar_pais' || estado === 'falta_frase'){
  nueva.capturas = capturasOp.map(c => ({ id: c.id, texto: c.texto, ts: c.ts, ref: c.ref, monto: c.monto, huella: c.huella,
                                         banco: c.banco || '', destino: c.destino || '',
                                         esEfectivo: Boolean(c.esEfectivo), efectivoPersona: c.efectivoPersona || '',
                                         hasta: (typeof c.hasta === 'number') ? c.hasta : venceEn(c.ts || ahora) }));
  if (propuestaNueva) nueva.cuentaPropuesta = propuestaNueva;
  // Falta el monto, no cuadra, o cuenta repetida por confirmar: las cuentas quedan guardadas.
  if (estado === 'falta_monto' || estado === 'no_cuadra' || estado === 'confirmar_pais' || estado === 'falta_frase') nueva.cuenta = { mensajes: cuentasOp, ts: ahora, hasta: venceEn(ahora) };
  if (estado === 'falta_frase'){      // lo que ya confirmo no se le vuelve a preguntar cuando mande la foto
    if (paisConfirmado) nueva.paisOk = { pais: paisConfirmado, ts: ahora, hasta: venceEn(ahora) };
    if (repetidaOk) nueva.repetidaOk = true;
  }
  if (estado === 'confirmar_pais' && preguntaPaisNueva) nueva.paisPregunta = preguntaPaisNueva;      // (17/12)
  if (estado === 'confirmar_pais' && preguntaCiudadNueva){ nueva.ciudadPregunta = preguntaCiudadNueva; if (paisConfirmado) nueva.paisOk = { pais: paisConfirmado, ts: ahora, hasta: venceEn(ahora) }; }
  if (estado === 'confirmar_repetida' && pedirConfirmarRepetida) {
    nueva.cuenta = { mensajes: pedirConfirmarRepetida.mensajes, ts: ahora, hasta: venceEn(ahora) };
    nueva.confirmarRepetida = { ts: ahora, hasta: venceEn(ahora) };
  }
} else if (estado === 'falta_captura'){
  nueva.cuenta = { mensajes: cuentasOp, ts: ahora, hasta: venceEn(ahora) };
} else if (estado === 'confirmar_correccion'){
  // Queda guardada por si es otro envio (y falta la captura), y con la pregunta hecha por si es la correccion.
  nueva.cuenta = { mensajes: cuentasAhora, ts: ahora, hasta: venceEn(ahora) };
  nueva.pregCorrige = { fila: candidata.id, mensajes: cuentasAhora, ts: ahora, hasta: ahora + HORAS_PREGUNTA_CORREGIR * 3600000 };
} else if (estado === 'correccion' || estado === 'correccion_tarde'){
  // nada queda pendiente: la correccion ya se pasa a transferir
} else {
  // repetido o nada: lo que estaba pendiente sigue pendiente
  nueva.cuenta = cuentaGuardada.length ? { mensajes: cuentaGuardada, ts: op.cuenta.ts, hasta: op.cuenta.hasta } : null;
  nueva.capturas = capturasGuardadas;
  if (pregCorrige) nueva.pregCorrige = pregCorrige;
}
if (estado !== 'completo' && (vipGuardado || mencionoVip)) {
  nueva.vip = (op.vip && vigente(op.vip)) ? op.vip : { ts: ahora, hasta: venceEn(ahora) };
}
// "No cuadra": la marca dice DESDE CUANDO (ts) y en que paso va. Sigue siendo la misma mientras no lo
// arregle, aunque escriba otra cosa o corrija solo una parte; se borra sola cuando la operacion se
// procesa. El workflow "Avisar deposito que no cuadra" solo actua si la marca sigue con el mismo ts.
// La PRIMERA vez se le pide vigilarla ('vigilar'); cuando pasa a un asesor, el aviso a transferir ('escalar').
let vigilarMonto = null;
if (estado === 'no_cuadra'){
  nueva.noCuadra = { ts: noCuadraViejo ? noCuadraViejo.ts : ahora, deposito: cuadre.deposito, suma: cuadre.suma, montos: cuadre.montos,
                     moneda: cuadre.moneda, paso: pasoNoCuadra };
  const datos = { token: nueva.noCuadra.ts, deposito: cuadre.deposito, suma: cuadre.suma, montos: cuadre.montos, moneda: cuadre.moneda };
  if (!noCuadraViejo) vigilarMonto = Object.assign({ modo: 'vigilar' }, datos);
  else if (escalarAhora) vigilarMonto = Object.assign({ modo: 'escalar' }, datos);
} else if (noCuadraViejo && estado !== 'completo' && estado !== 'confirmar_pais' && estado !== 'falta_frase' && nueva.capturas.length && nueva.cuenta){
  nueva.noCuadra = noCuadraViejo;      // todavia no lo arreglo (ej. le falta el monto a una, o mando una captura repetida)
}
// La frase del voucher: la marca dice desde cuando se le pidio; se borra sola cuando manda la foto con la frase. La PRIMERA vez se vigila.
if (sinFrase.length && nueva.capturas.length && (fraseVieja || pideFrase)){
  nueva.faltaFrase = fraseVieja || { ts: ahora, hasta: venceEn(ahora) };
  if (!fraseVieja) vigilarMonto = { modo: 'frase', token: ahora, deposito: montoDeposito, moneda: monedaDep || 'USD' };
}
// Transferencia por la app sin la frase: pasa igual y se le deja un aviso; si ya se le habia dicho en otro envio, mas fuerte.
// "no se ve" = esa captura no muestra el concepto: no se cuenta como reincidencia.
let avisoFrase = '';
if (estado === 'completo'){
  const vs = capturasOp.map(voucherDe).filter(v => v && !v.papel);
  const antesSinFrase = historial.some(r => r.estado !== 'cancelada' && listaDe(r.capturas).some(c => { const v = c && c.texto ? voucherDe(c) : null; return !!v && !v.papel && v.frase === 'no'; }));
  if (vs.some(v => v.frase === 'no')) avisoFrase = antesSinFrase ? AVISO_FRASE_REINCIDE_JK : AVISO_FRASE_JK;
  else if (vs.some(v => v.frase === 'no se ve')) avisoFrase = AVISO_FRASE_JK;
}
// "Verificar datos": cuando llegan los datos corregidos se arma la correccion ("Preparar Correccion" la
// publica en transferir) y la marca se borra. Mientras no lleguen, la marca sigue (hasta HORAS_CORREGIR);
// si en el medio se procesa otra operacion completa, tambien se borra.
let correccion = null;
if (estado === 'correccion'){
  const cc = refCorrige, mismos = t => datosDe(t).sort().join('|'), textoNuevo = textoCorrige.map(m => m.texto).join('\n\n');
  let mismoPais = false;      // la cuenta nueva sigue siendo del pais de la anterior
  try { const dN = DESTINO_DETAL.decidirCuenta(textoNuevo, '', ''); mismoPais = !!cc.grupoPais && (!dN.seguro || dN.grupo.toUpperCase() === cc.grupoPais); } catch(e){}
  // (31/12) Si la cuenta corregida es de una moneda que hoy no hay, sigue esperando; si no se sabe el pais, queda como estaba.
  const filaC = buscaFila(cc.fila) || historial.find(r => cc.publicacion && listaDe(r.id_msgs_grupo).indexOf(cc.publicacion) !== -1);
  let esperaMoneda = (filaC && (listaDe(filaC.cuentas)[0] || {}).esperaMoneda) || cc.esperaMoneda || null;
  try {
    const dE = DESTINO_DETAL.destinoDeCuenta(textoNuevo, '', ''), fE = sinDe(dE);
    if (fE) esperaMoneda = marcaEsperaJK(fE); else if (dE) esperaMoneda = null;
  } catch(e){}
  correccion = { publicacion: cc.publicacion || '', nombre: cc.nombre || '', cabecera: cc.cabecera || '', idCaptura: cc.idCaptura || '',
                 fila: cc.fila || '', espera: Boolean(cc.espera), igual: Boolean(cc.fila && cc.borrada && mismos(textoNuevo) && mismos(textoNuevo) === mismos(cc.datos)),
                 pais: cc.pais || '', grupoPais: mismoPais ? cc.grupoPais : '', cola: mismoPais ? (cc.cola || '') : '', montoViejo: cc.montoViejo,
                 esperaMoneda, nota: cc.nota || '', grupo: cc.grupo || '', idCuenta: (textoCorrige[0] && textoCorrige[0].id) || '', texto: textoNuevo };
} else if (corregir && estado !== 'completo' && estado !== 'correccion_tarde'){
  nueva.corregir = corregir;
}

// ===== CIERRES: "GRACIAS", "OK" SUELTOS Y MENSAJES SIN TEXTO =====
// Revision de los chats (20/11): el 20% de lo que escriben los clientes es "gracias" u "ok". Todo
// pasaba por la IA, que contestaba con relleno ("Aqui estoy para lo que necesites 😊").
//   - solo un agradecimiento -> sticker A SU ORDEN, sin IA, como mucho 1 cada MINUTOS_ENTRE_STICKERS
//   - solo un "ok" o "listo" -> nada, salvo que el ultimo mensaje del bot haya sido una pregunta
//   - sin texto              -> nada
// Solo cuando el mensaje es SOLO eso: "gracias, y la tasa?" u "ok, pasame la cuenta" van a la IA.
// El nodo "¿Qué Responder?" usa esta decision. Lo inesperado va siempre a la IA, como antes.

let accion = 'ia', motivoAccion = '';
if (estado === 'nada'){
  const cierre = tipoDeCierre(mensajes.map(m => (m && m.texto) || ''));
  if (cierre === 'vacio'){ accion = 'callar'; motivoAccion = 'mensaje sin texto'; }
  else if (cierre === 'gracias'){
    const reciente = typeof op.ultimoGracias === 'number' && (ahora - op.ultimoGracias) < MINUTOS_ENTRE_STICKERS * 60000;
    accion = reciente ? 'callar' : 'gracias';
    motivoAccion = reciente ? 'agradecimiento (ya tiene su sticker de hace poco)' : 'agradecimiento';
  } else if (cierre === 'acuse'){
    const p = ultimoFuePregunta();
    accion = (p === false) ? 'callar' : 'ia';
    motivoAccion = (p === false) ? 'ok suelto (el bot no habia preguntado nada)' : (p ? 'ok a una pregunta del bot' : 'ok suelto (no se sabe si el bot pregunto)');
  }
}
if (typeof op.ultimoGracias === 'number') nueva.ultimoGracias = op.ultimoGracias;
if (accion === 'gracias') nueva.ultimoGracias = ahora;

// ===== EL NOMBRE DEL CLIENTE: UNA SOLA VEZ CADA 24 H =====
// Antes el agente lo saludaba por su nombre en CADA mensaje. Ahora puede usarlo una vez (al
// saludar) y despues no, hasta que pasen HORAS_ENTRE_NOMBRES. Un sticker no gasta el saludo.
const nombreCliente = String(base.nombreCliente || '').trim();
const tocaNombre = !!nombreCliente && !(typeof op.ultimoSaludo === 'number' && (ahora - op.ultimoSaludo) < HORAS_ENTRE_NOMBRES * 3600000);
const reglaNombre = !nombreCliente ? '' : (tocaNombre
  ? 'NOMBRE DEL CLIENTE: si lo saludas, puedes saludarlo por su nombre (' + nombreCliente + ') UNA sola vez en esta respuesta. No lo repitas despues.'
  : 'NOMBRE DEL CLIENTE: NO escribas el nombre del cliente en esta respuesta (ya lo saludaste por su nombre hace poco). Contesta directo.');
if (typeof op.ultimoSaludo === 'number') nueva.ultimoSaludo = op.ultimoSaludo;
if (accion === 'ia' && tocaNombre) nueva.ultimoSaludo = ahora;

// ===== SALUDOS: BUENOS DIAS, BUENAS TARDES, BUENAS NOCHES (pedido de Kelvin, 24/11) =====
// Si el cliente saluda, el bot saluda de vuelta, tambien cuando su respuesta es una de las fijas ("Recibi tu
// comprobante...", "Listo, recibido!"): antes un "Buenos dias amigo, ayudame con ese envio" se contestaba
// sin saludar. Si el cliente dijo "buenos dias"/"buenas tardes"/"buenas noches", se le responde igual (puede
// escribir desde otro pais, con otra hora); si solo dijo "hola" o "buenas", el saludo es el de la hora de
// Ecuador. Lo ve la IA en su prompt (reglaSaludo).
function saludoDe(textos){
  const w = palabrasDe(textos.join(' '));
  for (let i = 0; i < w.length - 1; i++){
    if (!/^buen/.test(w[i])) continue;
    if (/^(dia|dias|dis|diad)$/.test(w[i + 1])) return 'dias';
    if (/^(tarde|tardes)$/.test(w[i + 1])) return 'tardes';
    if (/^(noche|noches)$/.test(w[i + 1])) return 'noches';
  }
  if (w.some(x => /^(hola|holi|ola|hey|buenas|saludos|epa|epale|bendiciones)$/.test(x))) return 'hola';
  return '';
}
function saludoDeLaHora(ms){
  const h = new Date(ms - 5 * 3600000).getUTCHours();          // hora de Ecuador
  return h < 5 ? 'noches' : (h < 12 ? 'dias' : (h < 19 ? 'tardes' : 'noches'));      // de madrugada (0 a 5 am) todavia es "buenas noches"
}
const SALUDOS = { dias: 'Buenos días', tardes: 'Buenas tardes', noches: 'Buenas noches' };
const clienteSaludo = saludoDe(mensajes.map(m => textoDelCliente(String((m && m.texto) || ''))).filter(Boolean));
const saludoHoy = SALUDOS[clienteSaludo && clienteSaludo !== 'hola' ? clienteSaludo : saludoDeLaHora(ahora)];
const reglaSaludo = (accion !== 'ia' || !clienteSaludo) ? '' :
  'SALUDO: el cliente te saludo. Empieza tu respuesta con "' + saludoHoy + '"'
  + (clienteSaludo === 'hola' ? ' (si solo dijo "hola", puedes empezar con "Hola" o con ese saludo)' : '') + ' y sigue con lo que toque. '
  + 'Si tu respuesta es una de las notas del [ESTADO DE LA OPERACION] ("Responde SOLO..."), el saludo es la UNICA excepcion: ponlo antes, con un emoji de la nota si cabe, y luego la frase de la nota tal cual. '
  + 'Si SOLO te saludo (sin pedir nada), contesta el saludo y preguntale en que lo puedes ayudar: "' + saludoHoy + ' 👋 ¿En qué puedo ayudarle hoy?" (Kelvin, 14/12: NUNCA "Dime, ¿qué necesitas?"). '
  + 'Si ademas pregunta como estas, contesta "Bien, gracias 🙏" y sigue.';

// ===== "¿YA LLEGO?": EL ESTADO DE LA ULTIMA OPERACION, PARA EL AGENTE =====
// Se le pasa siempre (si es de los ultimos DIAS_ULTIMA_OPERACION dias); el prompt le dice que la
// use solo si el cliente pregunta como va su envio. Las horas, en hora de Ecuador.
function horaEc(ms){ const d = new Date(ms - 5 * 3600000); let h = d.getUTCHours(); const m = h >= 12 ? 'pm' : 'am'; h = h % 12 || 12; return h + ':' + String(d.getUTCMinutes()).padStart(2, '0') + ' ' + m; }
function diaEc(ms){
  const dia = x => Math.floor((x - 5 * 3600000) / 86400000);
  const n = dia(ahora) - dia(ms);
  if (n === 0) return 'hoy';
  if (n === 1) return 'ayer';
  const d = new Date(ms - 5 * 3600000);
  return 'el ' + d.getUTCDate() + '/' + (d.getUTCMonth() + 1);
}
const cuando = ms => diaEc(ms) + ' a las ' + horaEc(ms);
let contextoOperaciones = '', esperaUltima = '';
const ultima = historial.find(r => r.estado !== 'cancelada' && r.estado !== 'repetida');
const msUltima = ultima ? Date.parse(ultima.creado) : NaN;
if (ultima && msUltima && (ahora - msUltima) <= DIAS_ULTIMA_OPERACION * 86400000){
  // Una fila por cuenta destino: las de la misma operacion comparten el id de la captura.
  const delMismo = historial.filter(r => r.estado !== 'cancelada' && r.estado !== 'repetida'
    && (ultima.id_msg_captura ? r.id_msg_captura === ultima.id_msg_captura : r.id === ultima.id));
  const n = delMismo.length;
  const enviadas = delMismo.filter(r => r.estado === 'enviada');
  const msEnviada = Math.max.apply(null, [0].concat(enviadas.map(r => Date.parse(r.enviada_en) || 0)));
  let txt = 'ULTIMA OPERACION DEL CLIENTE (usala solo si pregunta si ya llego o como va su envio): recibida ' + cuando(msUltima)
    + ((ultima.monto_deposito !== null && ultima.monto_deposito !== undefined) ? ', deposito de $' + Number(ultima.monto_deposito).toFixed(2) : '')
    + ', ' + n + (n === 1 ? ' cuenta destino' : ' cuentas destino') + '. Estado: ';
  if (n && enviadas.length === n){
    txt += 'ENVIADA' + (msEnviada ? ' ' + cuando(msEnviada) : '') + (n > 1 ? ' (las ' + n + ' cuentas)' : '') + ' (ya se le reenvio el comprobante por este chat).';
  } else if (enviadas.length){
    const faltan = n - enviadas.length;
    txt += 'EN PROCESO: ya salio ' + enviadas.length + ' de ' + n + (msEnviada ? ' (la ultima ' + cuando(msEnviada) + ')' : '')
      + '; falta el comprobante de ' + (faltan === 1 ? 'la otra cuenta' : 'las otras ' + faltan) + '.';
  } else if (delMismo.some(r => r.estado === 'en_espera')){
    txt += 'EN ESPERA (llego fuera de horario; se procesa ' + (hor.abierto ? 'en unos minutos' : hor.cuandoAbre) + ').';
  } else {
    txt += 'EN PROCESO (ya esta con la operadora; falta que mande el comprobante).';
  }
  // (31/12) Todavia no hay esa moneda: no decirle que ya sale.
  const espU = delMismo.filter(r => r.estado !== 'enviada').map(r => (listaDe(r.cuentas)[0] || {}).esperaMoneda).filter(x => x && sinDe(x.id));
  if (espU.length){
    esperaUltima = 'En este momento no tenemos ' + nombresTxtJK(espU) + ' 🙏 Tu envío ya está anotado: apenas ' + MARCA_ESPERA_JK + ' y sale.';
    txt += ' OJO: esta ESPERANDO MONEDA, hoy no hay ' + nombresTxtJK(espU) + '. Si pregunta como va, NO digas que ya sale: responde "' + esperaUltima + '".';
  }
  contextoOperaciones = txt;
}

// ===== EL CLIENTE PIDE SU COMPROBANTE (23/12) =====
// "Hay me pasa amigo para enviar el comprobante", con su envio ya en proceso, es que quiere el comprobante de la remesa para
// reenviarselo a su familia. La IA entendia lo contrario (que lo iba a mandar el) y contestaba "pásame la captura".
// Lo que NO cuenta: "ya te paso el comprobante", "te mando la captura" (ahi si lo manda el cliente).
// Con el envio PENDIENTE (ya paso su deposito y las cuentas, y falta nuestro comprobante) basta con que lo nombre: "y el capture?",
// "la captura amigo" es el NUESTRO (Kelvin, 23/12).
function pideSuComprobante(t, pendiente){
  const x = String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9 ]+/g, ' ').replace(/ +/g, ' ').trim();
  if (!/\b(comprobantes?|capturas?|captures?|recibos?|soportes?|vouchers?|bauchers?)\b/.test(x)) return false;
  if (/\b(te|le|les) (lo |la )?(paso|mando|envio|adjunto|pase|mande|envie|voy a|estoy)\b/.test(x)) return false;      // lo manda el cliente
  if (/\b(cuentas?|numeros?|datos|tasa|(pasar|mandar|enviar|reenviar)(te|le|les|telo|tela|selo|sela))\b/.test(x)) return false;      // pide otra cosa: "me pasas la cuenta para enviarte la captura"
  if (/\b((ya|aqui|ahi|aca) (te |le |les )?(lo |la )?(pase|mande|envie)|(aqui|ahi|aca) (esta|va)|voy a (pasar|mandar|enviar))\b/.test(x)) return false;      // "ahi esta la captura", "ya envie el comprobante"
  if (pendiente && !/\b(otro|otra|nuevo|nueva)\b/.test(x)) return true;
  return /\bme (lo |la )?(pasa|pasas|pase|pases|manda|mandas|mande|mandes|envia|envias|envie|envies|reenvia|reenvias|regala|regalas|da|das|puedes? (pasar|mandar|enviar|reenviar|dar|regalar)|podrias? (pasar|mandar|enviar|reenviar|dar|regalar)|ayudas? con)\b/.test(x)
    || /\b(pasame|mandame|enviame|reenviame|regalame|dame|pasamelo|mandamelo|enviamelo|(pasar|mandar|enviar|reenviar|dar|regalar)me)\b/.test(x);
}
const envioPendiente = /Estado: EN (PROCESO|ESPERA)/.test(contextoOperaciones);
const dichoAhora = mensajes.map(m => textoDelCliente(String((m && m.texto) || ''))).join(' ');
if (estado === 'nada' && !corregir && accion === 'ia' && contextoOperaciones && pideSuComprobante(dichoAhora, envioPendiente)){
  notaIA = '\n\n[ESTADO DE LA OPERACION: el cliente PIDE que le pasemos el comprobante de su remesa (para tenerlo o reenviarselo a su familia). '
    + 'NO es que el vaya a mandar una captura: PROHIBIDO pedirle la captura o el comprobante. Contesta segun la ULTIMA OPERACION DEL CLIENTE, con la regla "YA LLEGO?". '
    + 'Si ademas pregunto otra cosa, respondela tambien.]';
} else if (estado === 'nada' && !corregir && accion === 'ia' && envioPendiente
    && /\bya (te |le |les )?(deposite|transferi|pague|consigne|hice (el|la) (deposito|transferencia|pago))\b/
         .test(dichoAhora.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''))){
  // "Ya deposite" con un envio pendiente: casi siempre habla de ESE deposito, que ya esta recibido. Puede ser uno nuevo: se le deja abierto.
  notaIA = '\n\n[ESTADO DE LA OPERACION: el cliente dice que ya deposito, y su deposito anterior YA esta recibido (ver ULTIMA OPERACION DEL CLIENTE). '
    + 'NO le pidas esa captura otra vez. Dile como va, con la regla "YA LLEGO?", y agrega corto: "Si es un depósito nuevo, pásame esa captura porfa."]';
}

// ===== PERFIL AUTOMATICO DE HABITOS DEL CLIENTE (DETAL) =====
// Se calcula solo desde su historial real en Supabase (transacciones_detal_por_whatsapp) para que el bot
// sepa como suele enviar cada cliente (varias cuentas por deposito, VIP, banco de pago, destino) y conteste mas corto.
if ((!base.modo || base.modo === 'detal') && historial.length){
  const validas = historial.filter(r => r.estado !== 'cancelada' && r.estado !== 'repetida');
  if (validas.length){
    const porOp = {};
    const bancos = {};
    let nVipOps = 0, nBs = 0, nCol = 0;
    for (const r of validas){
      const k = r.id_msg_captura || String(r.id);
      porOp[k] = (porOp[k] || 0) + 1;
      const bo = String(r.banco_origen || '').trim();
      if (bo && !/no visible/i.test(bo)) bancos[bo] = (bancos[bo] || 0) + 1;
      const txtCtas = listaDe(r.cuentas).map(c => String((c && c.texto) || '')).join(' ');
      if (/\bvip\b/i.test(txtCtas)) nVipOps++;
      if (/\b(ves|bolivares|pago\s*movil|mercantil|banesco|bdv|venezuela|provincial|bnc|0102|0105|0134|0108|0191)\b/i.test(txtCtas)) nBs++;
      if (/\b(bancolombia|nequi|daviplata|davivienda|cop)\b/i.test(txtCtas)) nCol++;
    }
    const conteos = Object.values(porOp);
    const maxCtas = Math.max.apply(null, conteos);
    const opsVarias = conteos.filter(c => c > 1).length;
    const bancoTop = Object.entries(bancos).sort((a, b) => b[1] - a[1])[0];
    const rasgos = [];
    if (opsVarias > 0) rasgos.push('suele dividir 1 deposito en varias cuentas (hasta ' + maxCtas + ' cuentas por envio; ten paciencia si las pasa de a poco)');
    if (nVipOps > 0) rasgos.push('suele usar Tasa VIP');
    if (bancoTop) rasgos.push('suele pagar por ' + bancoTop[0]);
    if (nBs >= nCol && nBs > 0) rasgos.push('suele enviar a Venezuela (Bs)');
    else if (nCol > 0) rasgos.push('suele enviar a Colombia');
    if (rasgos.length){
      const perfilTxt = 'HABITOS DE ESTE CLIENTE (usalo para entenderlo mejor y responder mas corto y al grano, sin mencionarle que lees su historial): ' + rasgos.join('; ') + '.';
      contextoOperaciones = contextoOperaciones ? (contextoOperaciones + '\n' + perfilTxt) : perfilTxt;
    }
  }
}

// ===== FUERA DE HORARIO: LO QUE EL AGENTE TIENE QUE SABER =====
// Lo que contesta si preguntan por el horario: sale del horario de verdad (habitual o eventual), nunca escrito a mano en el prompt.
const horarioAtencion = (() => {
  const rangoTxt = r => 'de ' + horaJK(r[0]) + ' a ' + horaJK(r[1]);
  const normal = h => 'lunes a sabado ' + rangoTxt(h.semana) + ' y domingo ' + rangoTxt(h.domingo);
  const f = new Date(ahora - 5 * 3600000), hoy = f.toISOString().slice(0, 10);
  const ev = diaJK(f).ev;
  let t = normal(ev || HORARIO_JK) + '.';
  if (ev){
    const dia = x => new Date(x + 'T00:00:00Z');
    const fechas = Object.keys(ev.fechas || {}).filter(x => x >= hoy).sort();
    t = ev.nombre + ' (temporal): ' + t;
    if (fechas.length) t += ' Fechas especiales: ' + fechas.map(x => fechaJK(dia(x)) + ' ' + (ev.fechas[x] ? rangoTxt(ev.fechas[x]) : 'CERRADO')).join('; ') + '.';
    t += ' Desde el ' + fechaJK(new Date(dia(ev.hasta).getTime() + 86400000)) + ' vuelve el horario habitual: ' + normal(HORARIO_JK) + '.';
  }
  return t + (hor.noLabora ? ' HOY NO SE LABORA: abrimos ' + hor.cuandoAbre + '.' : ' Hoy atendemos ' + rangoTxt(hor.rango) + '.');
})();
const yaCerramos = hor.noLabora ? 'Hoy no estamos laborando 🕘' : 'Ya por hoy cerramos 🕘';
const horarioTexto = hor.abierto ? '' : ('HORARIO: ahora estamos CERRADOS (abrimos ' + hor.cuandoAbre + '). Atiende igual, pero esto MANDA sobre las otras reglas y sobre los ejemplos de abajo: '
  + 'si pregunta si seguimos trabajando, si estamos abiertos, si hay chance o si seguimos haciendo envios -> NUNCA digas "Sí, seguimos haciendo envíos" ni "Hola, sí"; responde: "' + yaCerramos + ' Te puedo cotizar y recibir desde ahora, pero el envío sale ' + hor.cuandoAbre + ' 👍"; '
  + 'si pide una cotizacion, COTIZALE NORMAL (con la herramienta, como siempre) y al final agrega una linea aparte: "' + yaCerramos + ' Si deseas depositar desde ahora, el envío sale ' + hor.cuandoAbre + ' 👍"; '
  + 'si pide la cuenta para depositar, dasela igual (la del dia) y agrega "El depósito se procesa ' + hor.cuandoAbre + ' 👍"; '
  + 'si es una queja o necesita un asesor: "Un asesor te contacta ' + hor.cuandoAbre + '".');

// ===== PREGUNTO ALGO JUNTO CON EL DEPOSITO (28/12) =====
// Mando el comprobante y "En cuanto esta la Taza", y la nota le ordenaba a la IA contestar SOLO "Listo, recibido!". Ahora contesta primero
// la pregunta y despues la frase. "Respuesta Final" revisa que la frase no falte (fraseNota).
function preguntaDe(textos){
  for (const t of textos) for (const linea of String(t || '').split('\n')){
    const x = linea.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\btaz(as?)\b/g, 'tas$1').replace(/[^a-z0-9$?]+/g, ' ').trim();
    if (!x || /[0-9]{7,}/.test(x)) continue;                                        // (los datos de la cuenta no son preguntas)
    const avisa = /\b(avis\w*|confirm\w*)\b/.test(x) && x.indexOf('?') === -1;     // "cuando salga me avisas"
    if (/\btasas?\b/.test(x) || /\b(en|a) (cuanto|como) (esta|estan|va|tienes?|tienen)\b.*\b(cambio|dolar\w*|bs|bolivar\w*|pesos?|soles)\b/.test(x)
        || /\bcuant[oa]s? (me |le |les |va a |van a )?(llegan?|llegar|llegaria|recib\w+|dan?|quedan?|seria|serian|bs|bolivares|pesos|soles)\b/.test(x)) return { tipo: 'tasa', texto: linea.trim() };
    if (!avisa && (/\b(cuanto|que tiempo) (tiempo |se )?(tardan?|demoran?)\b/.test(x) || /\b(cuando|a que hora|en cuanto tiempo) (me |le |les |ya )?(llega|llegaria|sale|saldria|cae|caeria|estaria|esta)\b/.test(x))) return { tipo: 'cuando', texto: linea.trim() };
  }
  return null;
}
const RX_SOLO = /Responde SOLO(?: esto[^":]*)?: "([\s\S]*?)"/i;
const fraseNota = ((notaIA.match(RX_SOLO) || [])[1] || '').trim();
let preguntaCliente = null;
if (fraseNota && !fraseEspera && ['completo', 'confirmar_efectivo', 'correccion', 'repetido', 'falta_frase'].indexOf(estado) !== -1){
  preguntaCliente = preguntaDe(mensajes.map(m => textoDelCliente(String((m && m.texto) || ''))));
  if (preguntaCliente){
    const como = preguntaCliente.tipo === 'tasa'
      ? 'Llama calculadora_remesas para ESTE deposito' + (montoDeposito !== null && monedaDep ? ' (' + montoTexto(montoDeposito, monedaDep) + ', direccion "directa")' : ' (si no sabes el monto, usa 100)')
        + ': el origen es el pais del comprobante y el destino, el de la cuenta destino'
        + (cuentasOp.length ? ' (' + cuentasOp.map(m => limpiarNotasBot(m.texto)).join(' / ').replace(/["\]\s]+/g, ' ').slice(0, 300) + ')' : '')
        + '; si es una cuenta o pago movil de Venezuela, son bolivares: NO preguntes nada. Dile en 1 linea cuanto llega y al final "Tasa: X.XX <codigo>". Si la herramienta no da el precio, no pongas numeros.'
      : 'Contestale corto: "' + (hor.abierto ? 'Ya queda en proceso 👍 Apenas salga te paso el comprobante por aquí.' : 'Sale ' + hor.cuandoAbre + ' 👍 Apenas salga te paso el comprobante por aquí.') + '"';
    notaIA = notaIA.replace(RX_SOLO, () => 'El cliente ADEMAS pregunto "' + preguntaCliente.texto.replace(/["\]]/g, '').slice(0, 120) + '". Contesta PRIMERO eso. ' + como
      + ' DESPUES, en una linea aparte, escribe tal cual: "' + fraseNota + '"');
  }
}

// ===== "LISTO, RECIBIDO!" SIN UN PEDIDO COMPLETO (28/12) =====
// El 23/12 la IA se lo dijo por su cuenta a un cliente que no habia mandado el comprobante, y no paso nada al grupo. Si la respuesta confirma
// y el pedido no esta completo, "Respuesta Final" manda esto en su lugar: lo que falta, o como va el que ya paso.
let siDiceRecibido = '';
if (['completo', 'confirmar_efectivo', 'correccion'].indexOf(estado) === -1){
  const va = (contextoOperaciones.match(/Estado: (ENVIADA|EN PROCESO|EN ESPERA)/) || [])[1] || '';
  siDiceRecibido = fraseNota ? fraseNota
    : estado === 'falta_frase' ? recordarFrase
    : esperaUltima && /EN (PROCESO|ESPERA)/.test(va) ? esperaUltima
    : va === 'EN PROCESO' ? 'Tu envío ya está en proceso 👍 Apenas salga te paso el comprobante por aquí. Si es un envío nuevo, pásame la captura del depósito y la cuenta destino.'
    : va === 'EN ESPERA' ? 'Tu envío ya está anotado y se procesa ' + (hor.abierto ? 'en unos minutos' : hor.cuandoAbre) + ' 👍 Si es un envío nuevo, pásame la captura del depósito y la cuenta destino.'
    : capturasOp.length ? 'Ya tengo tu comprobante 👍 Para procesarlo pásame bien los datos de la cuenta destino con su monto, porfa.'
    : (nueva.cuenta || cuentasOp.length) ? 'Ya tengo los datos de la cuenta 👍 Para procesarlo me falta la captura del depósito, pásamela porfa.'
    : 'Para procesar tu envío pásame porfa la captura del depósito y los datos de la cuenta destino (banco, número, titular y cédula) 🙏';
  if (reglaSaludo) siDiceRecibido = saludoHoy + ' 👋 ' + siDiceRecibido;
}

return [{ json: Object.assign({}, base, {
  estadoOperacion: estado,
  preguntaCliente,
  fraseNota,
  siDiceRecibido,
  sinMoneda,
  fraseEspera: fraseEspera ? (reglaSaludo ? saludoHoy + ' 👋 ' : '') + fraseEspera : '',
  pideFrase,
  avisoFrase,
  contextoOperaciones,
  registro,
  enEspera,
  abierto: hor.abierto,
  cuandoAbre: hor.cuandoAbre,
  noLabora: hor.noLabora,
  horarioTexto,
  horarioAtencion,
  accion,
  motivoAccion,
  reglaNombre,
  reglaSaludo,
  notaIA,
  textoAprobar,
  mensajesAprobar,
  idImagen,
  operacionNueva: JSON.stringify(nueva),
  vigilarMonto,
  correccion,
  esVip: Boolean(vipGuardado || mencionoVip),
  monedaDeposito: monedaDep || '',
  paisConfirmado: paisConfirmado || '',
  efectivoPersona: efectivoPersona || '',
  efectivoEnEspera: Boolean(estado === 'confirmar_efectivo' && !hor.abierto),
  capturasLeidas: capturas.map(c => ({ ref: c.ref, monto: c.monto, clase: c.clase }))
}), pairedItem: { item: 0 } }];
'@
    }
    type = 'n8n-nodes-base.code'
    typeVersion = 2
    position = @(
      ,1456
      ,48
    )
    id = 'a1b2c3d4-0002-4e00-9a00-operacion0002'
    name = 'Revisar Operacion'
  }
  ,[ordered]@{
    parameters = [ordered]@{
      value = '={{ $json.operacionNueva }}'
      expire = $true
      ttl = 432000
      keyType = 'string'
      key = '={{ ''op:'' + $(''Cuando lo Llama el Bot'').first().json.jid }}'
      operation = 'set'
    }
    type = 'n8n-nodes-base.redis'
    typeVersion = 1
    position = @(
      ,1632
      ,48
    )
    id = 'a1b2c3d4-0003-4e00-9a00-operacion0003'
    name = 'Redis Guardar Operacion'
    credentials = [ordered]@{
      redis = [ordered]@{
        id = 'SKkvpS5A65SOcmJs'
        name = 'Redis memoria para Cambios JK'
      }
    }
    onError = 'continueRegularOutput'
  }
  ,[ordered]@{
    parameters = [ordered]@{
      jsCode = @'
// ===== OPERACION COMPLETA FUERA DE HORARIO -> 'en_espera' =====
// De noche (o un domingo despues de las 2 pm) la operacion NO se pasa a transferir: se guarda aqui,
// una fila por cuenta destino, y el workflow "Liberar operaciones de la noche" la publica al abrir
// (9:05; el domingo 10:05), le manda al cliente el sticker de PEDIDO APROBADO y la pasa a
// 'en_proceso'. Pedido de Kelvin (20/11): "para no enredarnos en nuestra contabilidad y revisiones
// de la noche".
let ro = {};
try { ro = $('Revisar Operacion').first().json || {}; } catch(e){ ro = {}; }
if (!ro.enEspera) return [];
__ESPERA_MONEDA__
// ===== CUENTAS DESTINO, UNA POR BLOQUE (lo usan "Separar Cuentas", "Armar Filas Noche" y "Revisar Operacion") =====
// Los nombres son propios (montoDelBloque, limpiarNotasBot...) para no chocar con los de "Revisar Operacion".
// Las notas que escribe el propio bot al leer una imagen no son cuentas del cliente.
function limpiarNotasBot(t){
  return String(t || '')
    .replace(/\[El cliente envio un COMPROBANTE[^\]]*\]/gi, '')
    .replace(/\[El cliente envio una imagen que no parece[^\]]*\]/gi, '')
    .replace(/\[El cliente envio una imagen con una CUENTA bancaria\.?\s*Datos:\s*([^\]]*)\]/gi, 'Cuenta (imagen): $1')
    .trim();
}

// Monto del bloque: "$30", "30$", "30 usd", "$30,50". Si no hay, null.
// Primero se busca "$30" y despues "30$" EN LA MISMA LINEA. Con el salto de linea permitido, una
// cedula con "$60" en la linea de abajo salia como monto ("Ci 11111111 / $60" -> $11111111).
function montoDelBloque(t){
  const s = String(t);
  const m = s.match(/\$[ \t]*([0-9]+(?:[.,][0-9]{1,2})?)/) || s.match(/([0-9]+(?:[.,][0-9]{1,2})?)[ \t]*(?:\$|usd|dolares|dolar)/i);
  if (m){
    const v = parseFloat(String(m[1]).replace(',', '.'));
    if (!isNaN(v)) return v;
  }
  // Respaldo: linea que trae SOLO el monto sin signo $ (ej. "20", "35,50", "20 vip").
  // Nunca empieza en 0 (evita 0102/0105) y maximo 4 digitos enteros (evita cedulas).
  const lineas = s.split('\n').map(l => l.trim()).filter(Boolean);
  for (let i = lineas.length - 1; i >= 0; i--){
    const m2 = lineas[i].match(/^(?:monto\s*:?\s*)?([1-9][0-9]{0,3}(?:[.,][0-9]{1,2})?)(?:[ \t]+vip)?$/i);
    if (m2){
      const v2 = parseFloat(String(m2[1]).replace(',', '.'));
      if (!isNaN(v2) && v2 > 0) return v2;
    }
  }
  return null;
}

const CLAVES_CUENTA = ['bancolombia','nequi','pago movil','banco','cuenta','titular','cedula','cc ',' ci ',
                'swift','interbank','binance','zelle','pichincha','guayaquil','produbanco','pacifico',
                'bancolombia','ahorro','corriente','banesco','mercantil','provincial','bdv','bicentenario',
                'bancamiga','davivienda','daviplata','plin','yape','paypal','usdt','wallet','billetera'];
// Un bloque tambien es una cuenta si trae un numero largo o un correo, aunque no diga "banco":
// asi no se pierde el caso del 20/11 (pais, cuenta de 20 digitos, titular, cedula, monto).
function esBloqueCuenta(bloque){
  const bajo = ' ' + bloque.toLowerCase() + ' ';
  if (CLAVES_CUENTA.some(k => bajo.indexOf(k) !== -1)) return true;
  if (/[0-9]{10,}/.test(bajo.replace(/([0-9])[ .-](?=[0-9])/g, '$1'))) return true;
  return /[^ @]+@[^ @]+\.[a-z]{2,}/.test(bajo);
}

// ---------- cuantas cuentas trae un mensaje ----------
// Antes se partia el mensaje en cada renglon vacio. Pero muchos clientes escriben UNA cuenta con
// renglones vacios en el medio ("Banco / (vacio) / numero / (vacio) / titular y cedula / (vacio) / $60"),
// y al grupo iban 2 o 3 publicaciones sin monto (revision de los chats reales, 21/11). Ahora las cuentas
// se cuentan por lo que las identifica: un numero de cuenta o telefono, un correo o una billetera.
// La cedula NO cuenta: "C.I: 0900000001" tiene 10 digitos pero no es otra cuenta.
function tieneIdentificador(p){
  for (const l of String(p).split('\n')){
    // Tampoco un telefono de contacto ("Contactanos al 09...", "WhatsApp 09...").
    const sinCedula = l.replace(/(c\.?\s?i\b\.?|c\.?\s?c\b\.?|c[eé]d(ula)?\b\.?|rif\b|dni\b|pasaporte|\b[ve]-)\s*:?\s*[0-9][0-9 .\-]*/gi, ' ')
                       .replace(/(cont[aá]ct\w*|whats?app|wsp)\s*(al|:)?\s*\+?[0-9][0-9 .\-]*/gi, ' ');
    if (/[0-9]{10,}/.test(sinCedula.replace(/([0-9])[ .\-](?=[0-9])/g, '$1'))) return true;
    if (/[^\s@]+@[^\s@]+\.[a-z]{2,}/i.test(l)) return true;
    if (/(^|\s)[A-Za-z0-9]{26,}(\s|$)/.test(l)) return true;
  }
  return false;
}
// Con que suele empezar una cuenta (para saber donde empieza la siguiente).
const BANCOS_INICIO = /(banco|bank|bancolombia|nequi|daviplata|pago\s*m[oó]vil|zelle|binance|pichincha|guayaquil|produbanco|pac[ií]fico|banesco|mercantil|provincial|bdv|bicentenario|bancamiga|bnc|davivienda|interbank|bcp|scotiabank|yape|plin|paypal|usdt)/i;
// Un pedazo que es solo el monto ("$60", "40$", "Monto 25 usd").
const soloMonto = p => String(p).length <= 30 && montoDelBloque(p) !== null && !/[0-9]{6,}/.test(String(p).replace(/[ .,\-]/g, ''));
// Un pedazo que parece el nombre del titular (pocas palabras, solo letras). La charla no ("gracias amigo").
const CHARLA = /\b(hola|buen[oa]s?|d[ií]as|tardes|noches|gracias|porfa|favor|amig[oa]|herman[oa]|ok|listo|dale|saludos|bendiciones|av[ií]same|avisa|espero|cuando|llegue)\b/i;
const nombreProbable = p => /^[A-Za-zÁÉÍÓÚáéíóúÑñÜü .']{3,60}$/.test(String(p)) && String(p).trim().split(/\s+/).length <= 5 && !CHARLA.test(p);
function cuentasDelMensaje(t){
  const partes = String(t).split(/\n\s*\n+/).map(x => x.trim()).filter(Boolean);
  const sirve = p => esBloqueCuenta(p) || soloMonto(p) || nombreProbable(p);
  // De cada cuenta se quita lo que viene antes de sus datos (el saludo) y la charla.
  const armar = piezas => { const d = piezas.findIndex(p => esBloqueCuenta(p)); return d === -1 ? '' : piezas.slice(d).filter(sirve).join('\n'); };
  const conId = partes.filter(tieneIdentificador).length;
  if (conId <= 1) return [armar(partes)].filter(Boolean);          // UNA sola cuenta, aunque traiga renglones vacios
  // VARIAS cuentas: cada una empieza con su banco o su numero; el titular, la cedula y el monto que vienen
  // despues son de esa misma cuenta.
  const grupos = [];
  let actual = null;
  for (const p of partes){
    const id = tieneIdentificador(p);
    const otra = actual && actual.id && (id || (BANCOS_INICIO.test(p) && !soloMonto(p)));
    if (!actual || otra){ actual = { piezas: [], id: false }; grupos.push(actual); }
    actual.piezas.push(p);
    if (id) actual.id = true;
  }
  return grupos.map(g => armar(g.piezas)).filter(Boolean);
}

// Un bloque por cuenta, con la cabecera "nombre - $monto". Se recorre mensaje por mensaje para que
// cada bloque conserve el id del mensaje del que salio (para citarselo al cliente despues).
// Si no se reconoce ningun bloque (lo escribio de una forma rara), va todo junto, como antes: es
// preferible a dejar a la operadora sin la cuenta.
// El monto del deposito: la suma de las capturas, solo si se les leyo el monto a TODAS (si no, el de
// respaldo, o nada). Sirve para la cabecera cuando el cliente mando UNA sola cuenta sin monto.
function montoDelDeposito(ro, respaldo){
  const cs = ((ro && ro.registro) || {}).capturas || [];
  if (new Set(cs.map(c => c.moneda).filter(Boolean)).size > 1) return null;   // monedas distintas: no se suman (28/12)
  if (cs.length && cs.every(c => typeof c.monto === 'number' && !isNaN(c.monto))) return Math.round(cs.reduce((a, c) => a + c.monto, 0) * 100) / 100;
  return (typeof respaldo === 'number' && !isNaN(respaldo)) ? respaldo : null;
}

function fmtMonto(n){
  const r = Math.round(n * 100) / 100;
  return Number.isInteger(r) ? String(r) : r.toFixed(2);
}
function reemplazarMontoEnBloque(t, montoViejo, montoNuevo){
  const s = String(t || '');
  const nuevoStr = fmtMonto(montoNuevo);
  let cambiado = false;
  const rep = re => s.replace(re, (full, num) => {
    if (cambiado) return full;
    const v = parseFloat(String(num).replace(',', '.'));
    if (!isNaN(v) && Math.abs(v - montoViejo) < 0.01) {
      cambiado = true;
      return full.replace(num, nuevoStr);
    }
    return full;
  });
  let res = rep(/\$[ \t]*([0-9]+(?:[.,][0-9]{1,2})?)/g);
  if (!cambiado) res = rep(/([0-9]+(?:[.,][0-9]{1,2})?)[ \t]*(?:\$|usd|dolares|dolar)/gi);
  return res;
}
function bloquesDeCuentas(lista, nombre, todoSiNada, idTodo, montoDeposito, opts){
  opts = opts || {};
  const modoTarifa = opts.modoTarifa || 'detal';
  const comisionVip = (typeof opts.comisionVip === 'number' && opts.comisionVip >= 0) ? opts.comisionVip : 0;
  const esVipGlobal = Boolean(opts.esVipGlobal);
  const monedaDeposito = String(opts.monedaDeposito || '');
  const esDetalUsd = (!modoTarifa || modoTarifa === 'detal') && (!monedaDeposito || monedaDeposito === 'USD');
  const permiteVip = esDetalUsd && comisionVip > 0;
  const out = [];
  for (const m of (lista || [])){
    const t = limpiarNotasBot(m && m.texto);
    if (!t) continue;
    for (const bloque of cuentasDelMensaje(t)){
      const monto = montoDelBloque(bloque);
      const mencionoVip = /\bvip\b/i.test(bloque);
      const vip = permiteVip && mencionoVip;
      out.push({ cuenta: nombre + (monto !== null ? ' - $' + monto : '') + '\n\n' + bloque, idCuenta: (m && m.id) || '', monto, texto: bloque, vip, mencionoVip });
    }
  }
  if (!out.length){
    const todo = String(todoSiNada || '').trim();
    if (todo){
      const mencionoVip = /\bvip\b/i.test(todo);
      const vip = permiteVip && mencionoVip;
      out.push({ cuenta: nombre + '\n\n' + todo, idCuenta: idTodo || '', monto: null, texto: todo, vip, mencionoVip });
    }
  }
  if (out.length === 1 && esVipGlobal){
    out[0].mencionoVip = true;
    if (permiteVip) out[0].vip = true;
  }
  const limpiarPalabraVip = txt => String(txt || '').replace(/[ \t]*\bvip\b[ \t]*/gi, ' ').replace(/[ \t]+\n/g, '\n').replace(/\n[ \t]+/g, '\n').replace(/[ \t]{2,}/g, ' ').trim();
  // UNA sola cuenta y sin monto: va con el monto del deposito (21/11). Si es VIP (con comision activa), descuenta la comision VIP ($1).
  if (out.length === 1 && out[0].monto === null && typeof montoDeposito === 'number' && !isNaN(montoDeposito)){
    if (out[0].vip && montoDeposito > comisionVip){
      out[0].monto = Math.round((montoDeposito - comisionVip) * 100) / 100;
      out[0].cuenta = nombre + ' - $' + fmtMonto(out[0].monto) + ' VIP\n\n' + out[0].texto;
    } else {
      if (!permiteVip && out[0].mencionoVip) out[0].texto = limpiarPalabraVip(out[0].texto);
      out[0].monto = montoDeposito;
      out[0].cuenta = nombre + ' - $' + montoDeposito + '\n\n' + out[0].texto;
    }
    return out;
  }
  // Sin VIP activo (ej. Promo Navidena sin comision de $1): si el cliente puso "VIP" por costumbre y resto $1,
  // devolvemos ese $1 para pasar el monto completo del deposito y limpiamos la palabra VIP.
  if (!permiteVip && esDetalUsd && out.some(c => c.mencionoVip)){
    const todasConMonto = out.every(c => typeof c.monto === 'number' && !isNaN(c.monto));
    if (todasConMonto && typeof montoDeposito === 'number' && !isNaN(montoDeposito)){
      const nMencion = out.filter(c => c.mencionoVip).length;
      const suma = Math.round(out.reduce((a, c) => a + Number(c.monto), 0) * 100) / 100;
      if (nMencion > 0 && Math.abs((suma + nMencion) - montoDeposito) <= 0.05){
        for (const c of out){
          if (c.mencionoVip){
            const viejo = c.monto;
            c.monto = Math.round((viejo + 1) * 100) / 100;
            c.texto = reemplazarMontoEnBloque(c.texto, viejo, c.monto);
          }
        }
      }
    }
    for (const c of out){
      if (c.mencionoVip){
        c.texto = limpiarPalabraVip(c.texto);
        c.cuenta = nombre + (c.monto !== null ? ' - $' + fmtMonto(c.monto) : '') + '\n\n' + c.texto;
      }
    }
  }
  // Comision VIP ($1 por cada cuenta VIP): si el cliente puso el monto bruto del deposito sin restar la comision, se resta aqui.
  if (permiteVip && out.some(c => c.vip)){
    const todasConMonto = out.every(c => typeof c.monto === 'number' && !isNaN(c.monto));
    if (todasConMonto && typeof montoDeposito === 'number' && !isNaN(montoDeposito)){
      const suma = Math.round(out.reduce((a, c) => a + Number(c.monto), 0) * 100) / 100;
      if (Math.abs(suma - montoDeposito) <= 0.05){
        for (const c of out){
          if (c.vip && c.monto > comisionVip){
            const viejo = c.monto;
            c.monto = Math.round((viejo - comisionVip) * 100) / 100;
            c.texto = reemplazarMontoEnBloque(c.texto, viejo, c.monto);
          }
        }
      }
    }
    for (const c of out){
      if (c.vip){
        c.cuenta = nombre + (c.monto !== null ? ' - $' + fmtMonto(c.monto) : '') + ' VIP\n\n' + c.texto;
      }
    }
  }
  return out;
}
// Lo comun a todas las cuentas de un deposito: quien, cuanto, referencia, banco y las capturas.
function filaBase(reg, numeroOJid, nombre, idImagen){
  reg = reg || {};
  const capturas = Array.isArray(reg.capturas) ? reg.capturas : [];
  const unicos = a => a.filter((x, i) => x && a.indexOf(x) === i);
  // Depositos en monedas distintas (dolares y bolivares) no se suman: el monto queda vacio y cada uno esta en 'capturas' (28/12).
  const montos = unicos(capturas.map(c => c.moneda)).length > 1 ? [] : capturas.map(c => c.monto).filter(m => typeof m === 'number' && !isNaN(m));
  return {
    whatsapp: String(numeroOJid || '').split('@')[0].replace(/\D/g, ''),
    nombre_cliente: nombre || null,
    monto_deposito: montos.length ? Math.round(montos.reduce((a, b) => a + b, 0) * 100) / 100 : null,
    ref_deposito: unicos(capturas.map(c => c.ref)).join(', ') || null,
    banco_origen: unicos(capturas.map(c => c.banco)).join(', ') || null,
    huella_foto: (capturas.find(c => c.huella) || {}).huella || null,
    id_msg_captura: idImagen || (capturas[0] || {}).id || null,
    capturas
  };
}
let jid = '', pushName = '', nombreCargado = '';
try { const d = $('Cuando lo Llama el Bot').first().json.body.data; jid = String(d.key.remoteJid || ''); pushName = String(d.pushName || '').trim(); } catch(e){}
try { nombreCargado = String($('Cuando lo Llama el Bot').first().json.nombreCargado || '').trim(); } catch(e){}
const nombre = nombreCargado || pushName || 'Cliente';
const cuentasTexto = ((ro.registro || {}).cuentas || []).map(c => c.texto).join('\n\n');
let modoTarifaNoche = 'detal', comisionVipNoche = 0;
try {
  const cj = $('Code in JavaScript').first().json || {};
  modoTarifaNoche = cj.modo || 'detal';
  const lv = Array.isArray(cj.lista) ? cj.lista.filter(p => typeof p.ComisionVIP_USD === 'number' && p.ComisionVIP_USD > 0) : [];
  if (lv.length) comisionVipNoche = lv[0].ComisionVIP_USD;
} catch(e){}
const bloques = bloquesDeCuentas(ro.mensajesAprobar || [], nombre, cuentasTexto, '', montoDelDeposito(ro, null), {
  modoTarifa: modoTarifaNoche,
  comisionVip: comisionVipNoche,
  esVipGlobal: Boolean(ro.esVip),
  monedaDeposito: ro.monedaDeposito || ''
});
const base = filaBase(ro.registro, jid, nombre, ro.idImagen);
// DETAL A GRUPOS DE PAIS (17/12): de noche tambien se decide AQUI a que grupo va cada cuenta y con que texto (el monto local
// con las tasas de AHORA, las que se le cotizaron al cliente). "Liberar operaciones de la noche" solo busca el grupo y lo
// publica al abrir; si no lo encuentra, la cuenta va a transferir como siempre.
__DESTINO_DETAL__
let porPais = bloques;
try {
  let paisesN = [];
  try { const sd = $getWorkflowStaticData('global'); if (sd && Array.isArray(sd.paisesData)) paisesN = sd.paisesData; } catch(e){}
  const regN = ro.registro || {};
  porPais = DESTINO_DETAL.repartirPorPais(bloques, {
    nombre, soloTexto: true, confirmado: ro.paisConfirmado || '', paises: paisesN,
    mensajes: (ro.mensajesAprobar || []).map(m => ({ id: (m && m.id) || '', texto: limpiarNotasBot(m && m.texto) })),
    origen: DESTINO_DETAL.origenDelDeposito(regN.capturas, ro.monedaDeposito), deposito: montoDelDeposito(ro, null), comisionVip: comisionVipNoche
  });
} catch(e){ porPais = bloques; }
return porPais.map((b, i) => ({ json: Object.assign({}, base, {
  estado: 'en_espera',
  cuentas: [Object.assign({ id: b.idCuenta || '', texto: b.texto, monto: b.monto, vip: Boolean(b.vip) },
                          b.grupoNombre && b.textoPais ? { pais: b.pais || '', grupoPais: b.grupoNombre, textoPais: b.textoPais } : (b.pais ? { pais: b.pais } : {}),
                          (e => e ? { esperaMoneda: marcaEsperaJK(e, jid) } : {})(buscaSinMonedaJK(ro.sinMoneda, b.destino)))],      // (31/12) hoy no hay esa moneda
  id_msgs_grupo: [],
  fuera_de_horario: true,
  publicado_en: null,
  notas: bloques.length > 1 ? ('Cuenta ' + (i + 1) + ' de ' + bloques.length + ' del mismo deposito') : null
}) }));
'@
    }
    type = 'n8n-nodes-base.code'
    typeVersion = 2
    position = @(
      ,2160
      ,-128
    )
    id = 'a1b2c3d4-0012-4e00-9a00-horario000012'
    name = 'Armar Filas Noche'
    onError = 'continueRegularOutput'
  }
  ,[ordered]@{
    parameters = [ordered]@{
      jsCode = @'
// Agrupa las filas nocturnas en un solo paquete para "Bot JK - Publicar y Registrar Operacion".
const filas = $input.all().map(i => i.json).filter(Boolean);
if (!filas.length) return [];
return [{ json: { modoPublicar: 'noche', filas } }];
'@
    }
    type = 'n8n-nodes-base.code'
    typeVersion = 2
    position = @(
      ,2380
      ,-128
    )
    id = 'e1f2a3b4-0003-4c00-9c00-pubnoche0001'
    name = 'Empaquetar Noche'
    onError = 'continueRegularOutput'
  }
  ,[ordered]@{
    parameters = [ordered]@{
      jsCode = @'
// Lo que "Revisar Operacion" pide hacer con un deposito que NO cuadra con las cuentas, en el workflow
// "Avisar deposito que no cuadra":
//   modo 'vigilar' (la PRIMERA vez): a los 5 minutos le recuerda al cliente y a los 10 avisa al grupo de
//                                     avisos, si no lo arreglo;
//   modo 'escalar' (el cliente dice que esta bien asi): deja un aviso en el grupo de transferir;
//   modo 'frase' (29/12, el papel del deposito sin la frase): a los 15 minutos avisa al grupo de avisos.
// Si no hay nada que hacer, aqui termina (y no se llama a nadie).
let ro = {};
try { ro = $('Revisar Operacion').first().json || {}; } catch(e){ ro = {}; }
const v = ro.vigilarMonto;
if (!v || !v.token) return [];
let jid = '', pushName = '', nombreCargado = '';
try { jid = String($('Cuando lo Llama el Bot').first().json.jid || ''); } catch(e){}
try { pushName = String($('Cuando lo Llama el Bot').first().json.body.data.pushName || '').trim(); } catch(e){}
try { nombreCargado = String($('Cuando lo Llama el Bot').first().json.nombreCargado || '').trim(); } catch(e){}
if (!jid) return [];
return [{ json: { modo: ['escalar', 'frase'].indexOf(v.modo) !== -1 ? v.modo : 'vigilar', jid, token: v.token, nombre: nombreCargado || pushName || 'Cliente',
                  numero: jid.split('@')[0], deposito: v.deposito, suma: v.suma, montos: v.montos || [], moneda: v.moneda || 'USD' } }];
'@
    }
    type = 'n8n-nodes-base.code'
    typeVersion = 2
    position = @(
      ,2160
      ,416
    )
    id = 'b7c8d9e0-0001-4f00-9b00-vigilarmonto1'
    name = 'Preparar Vigilancia Monto'
  }
  ,[ordered]@{
    parameters = [ordered]@{
      workflowId = [ordered]@{
        mode = 'id'
        __rl = $true
        value = '5GUqzdpeeJBttqgd'
      }
      workflowInputs = [ordered]@{
        value = @{}
        mappingMode = 'defineBelow'
        schema = @()
        attemptToConvertTypes = $false
        matchingColumns = @()
        convertFieldsToString = $true
      }
      source = 'database'
      mode = 'once'
      options = [ordered]@{
        waitForSubWorkflow = $false
      }
    }
    id = 'b7c8d9e0-0002-4f00-9b00-vigilarmonto2'
    name = 'Vigilar Monto'
    type = 'n8n-nodes-base.executeWorkflow'
    typeVersion = 1.3
    position = @(
      ,2336
      ,416
    )
    onError = 'continueRegularOutput'
  }
  ,[ordered]@{
    parameters = [ordered]@{
      jsCode = @'
// El cliente mando los datos corregidos de la cuenta que la operadora pidio verificar ("Revisar Operacion"
// lo decide). Se arma la publicacion para transferir: marcada como CORREGIDA, con el nombre y el monto.
let ro = {};
try { ro = $('Revisar Operacion').first().json || {}; } catch(e){ ro = {}; }
const c = ro.correccion;
if (!c || !c.texto || !(c.publicacion || (c.fila && c.espera))) return [];
let jid = '';
try { jid = String($('Cuando lo Llama el Bot').first().json.jid || ''); } catch(e){}
if (!jid) return [];
// La cabecera: la de la publicacion original ("Nombre - $10"); si los datos nuevos traen otro monto, ese.
const montoNuevo = (String(c.texto).match(/\$[ \t]*([0-9]+(?:[.,][0-9]{1,2})?)/) || String(c.texto).match(/([0-9]+(?:[.,][0-9]{1,2})?)[ \t]*(?:\$|usd)/i) || [])[1] || '';
const montoViejo = (String(c.cabecera || '').match(/ - \$([0-9]+(?:[.,][0-9]{1,2})?)/) || [])[1] || '';
const monto = montoNuevo || montoViejo;
const nombre = String(c.nombre || 'Cliente');
const cabecera = montoNuevo ? (nombre + ' - $' + montoNuevo) : (c.cabecera || nombre);
// (30/12) Si la cambio el propio cliente (la borro, o dijo que era para corregir), se dice que la anterior ya no va.
const titulo = !c.fila ? 'DATOS CORREGIDOS (la operadora pidió: ' + String(c.nota || 'verificar') + ')'
  : c.igual ? 'DATOS CORREGIDOS: el cliente mandó la MISMA cuenta otra vez, sí se puede pagar' : 'DATOS CORREGIDOS por el cliente: paga a ESTA, la cuenta anterior NO va';
const texto = '✏️ ' + titulo + (c.esperaMoneda ? ' (⏳ todavía no hay ' + c.esperaMoneda.nombre + ')' : '') + '\n' + cabecera + '\n\n' + String(c.texto).trim();
// Lo que llego de noche todavia no esta en el grupo: solo se cambia la fila, y al abrir sale con la cuenta buena.
// (30/12) Los montos que el bot calculo (pesos, soles...) se repiten, salvo que el cliente haya cambiado el monto.
const cola = (montoNuevo && parseFloat(montoNuevo.replace(',', '.')) !== c.montoViejo) ? '' : String(c.cola || '');
const porPais = c.grupoPais && cola ? { pais: c.pais, grupoPais: c.grupoPais, cola, textoPais: nombre.toUpperCase() + '\n\n' + String(c.texto).trim() + cola } : { pais: c.pais || '' };
if (c.esperaMoneda) porPais.esperaMoneda = Object.assign({ jid }, c.esperaMoneda);
return [{ json: Object.assign(porPais, { modoPublicar: c.fila && c.espera ? 'correccion_espera' : 'correccion', fila: c.fila || '', jid, nombre, publicacion: c.publicacion, idCaptura: c.idCaptura || '', idCuenta: c.idCuenta || '', nota: c.nota || '',
                  datos: String(c.texto).trim(), grupo: String(c.grupo || ''), monto: monto ? parseFloat(monto.replace(',', '.')) : null, texto }) }];
'@
    }
    type = 'n8n-nodes-base.code'
    typeVersion = 2
    position = @(
      ,2160
      ,736
    )
    id = 'c9d0e1f2-0001-4a00-9c00-correccion01'
    name = 'Preparar Correccion'
  }
  ,[ordered]@{
    parameters = [ordered]@{
      workflowId = [ordered]@{
        mode = 'id'
        __rl = $true
        value = 'EVe1KsFiKhZtv4zK'
      }
      workflowInputs = [ordered]@{
        value = @{}
        mappingMode = 'defineBelow'
        schema = @()
        attemptToConvertTypes = $false
        matchingColumns = @()
        convertFieldsToString = $true
      }
      source = 'database'
      mode = 'once'
      options = [ordered]@{
        waitForSubWorkflow = $false
      }
    }
    id = 'e1f2a3b4-0004-4c00-9c00-publicar0001'
    name = 'Ejecutar Publicacion'
    type = 'n8n-nodes-base.executeWorkflow'
    typeVersion = 1.3
    position = @(
      ,2900
      ,320
    )
    onError = 'continueRegularOutput'
  }
  ,[ordered]@{
    parameters = [ordered]@{
      options = [ordered]@{
        renameFallbackOutput = 'ia'
        fallbackOutput = 'extra'
      }
      rules = [ordered]@{
        values = @(
          ,[ordered]@{
            outputKey = 'gracias'
            renameOutput = $true
            conditions = [ordered]@{
              options = [ordered]@{
                typeValidation = 'loose'
                leftValue = ''
                caseSensitive = $true
              }
              conditions = @(
                ,[ordered]@{
                  operator = [ordered]@{
                    operation = 'equals'
                    type = 'string'
                  }
                  rightValue = 'gracias'
                  id = 'q-gracias'
                  leftValue = '={{ $(''Revisar Operacion'').first().json.accion }}'
                }
              )
              combinator = 'and'
            }
          }
          ,[ordered]@{
            outputKey = 'callar'
            renameOutput = $true
            conditions = [ordered]@{
              options = [ordered]@{
                typeValidation = 'loose'
                leftValue = ''
                caseSensitive = $true
              }
              conditions = @(
                ,[ordered]@{
                  operator = [ordered]@{
                    operation = 'equals'
                    type = 'string'
                  }
                  rightValue = 'callar'
                  id = 'q-callar'
                  leftValue = '={{ $(''Revisar Operacion'').first().json.accion }}'
                }
              )
              combinator = 'and'
            }
          }
        )
      }
    }
    type = 'n8n-nodes-base.switch'
    typeVersion = 3.2
    position = @(
      ,1984
      ,48
    )
    id = 'a1b2c3d4-0005-4e00-9a00-cierres00005'
    name = '¿Qué Responder?'
  }
  ,[ordered]@{
    parameters = [ordered]@{
      url = 'http://evolution-api:8080/message/sendSticker/BOT%20JK%20Kelvin'
      options = @{}
      specifyBody = 'json'
      method = 'POST'
      headerParameters = [ordered]@{
        parameters = @(
          ,[ordered]@{
            value = 'application/json'
            name = 'Content-Type'
          }
        )
      }
      sendBody = $true
      sendHeaders = $true
      jsonBody = '={ "number": "{{ $("Cuando lo Llama el Bot").first().json.jid }}", "sticker": "https://grupojk-cambios.github.io/grupojk-conversor/logos/sticker-a-su-orden.webp" }'
      genericAuthType = 'httpHeaderAuth'
      authentication = 'genericCredentialType'
    }
    id = 'a1b2c3d4-0006-4e00-9a00-cierres00006'
    name = 'Sticker A Su Orden'
    type = 'n8n-nodes-base.httpRequest'
    typeVersion = 4
    position = @(
      ,2160
      ,208
    )
    onError = 'continueRegularOutput'
    retryOnFail = $true
    maxTries = 2
    waitBetweenTries = 1000
    credentials = [ordered]@{
      httpHeaderAuth = [ordered]@{
        id = '70cMtifwmTdIqY1l'
        name = 'Evolution apikey Kelvin 0380'
      }
    }
  }
  ,[ordered]@{
    parameters = [ordered]@{
      promptType = 'define'
      options = [ordered]@{
        systemMessage = @'
=Eres asistente de *Cambios JK🚛* por WhatsApp. RESPONDE EN MAXIMO 1-2 LINEAS, super corto, directo y al grano (si arriba ves HABITOS DE ESTE CLIENTE, usalos para entenderlo rapido y no preguntar cosas obvias). 1 emoji maximo (nunca 😊). NO repitas frases de cortesia.

El cliente puede enviarte VARIOS mensajes juntos (separados por saltos de linea). Leelos todos y responde UNA sola vez, corto.

Tarifa de este cliente: {{ $node["Code in JavaScript"].json.modo }} (detal=publico, mayor=mayorista). Nunca menciones lo mayorista a un cliente detal.
{{ $node["Code in JavaScript"].json.clienteContexto ? ('CONTEXTO DEL CLIENTE (usalo con naturalidad para atender mejor): ' + $node["Code in JavaScript"].json.clienteContexto) : '' }}
{{ $('Revisar Operacion').first().json.reglaNombre || '' }}
{{ $('Revisar Operacion').first().json.reglaSaludo || '' }}
{{ $('Revisar Operacion').first().json.contextoOperaciones || '' }}
{{ $('Revisar Operacion').first().json.horarioTexto || '' }}

Tasas de hoy (Envio/Recibo ya con margen; "N/D" = no disponible):
{{ JSON.stringify($node["Code in JavaScript"].json.lista) }}

CUENTAS DEL DIA para pagar/depositar (UNA sola cuenta por pais por dia; usa el campo "Datos" tal cual):
{{ JSON.stringify($node["Code in JavaScript"].json.cuentasIA || $node["Code in JavaScript"].json.cuentas) }}
{{ $node["Code in JavaScript"].json.monedasHoyTexto || '' }}

REGLAS:
- MONTO a convertir, cruce entre paises, o dolares/USDT/euros (EsDolar:true): USA la herramienta calculadora_remesas (pais_origen, pais_destino, monto, direccion "directa"/"inversa", modo "{{ $node["Code in JavaScript"].json.modo }}"). NUNCA calcules tu; da el numero que devuelve la herramienta.
- LLAMA LA HERRAMIENTA SIEMPRE (LA REGLA MAS IMPORTANTE DE TODAS): para dar CUALQUIER cifra (tasa, monto, "recibes X") DEBES llamar calculadora_remesas en ESTE MISMO turno. Si en este turno no llamaste la herramienta, NO puedes escribir ningun numero: en ese caso pregunta lo que falte en vez de inventar.
- EL ORIGEN Y EL DESTINO SALEN DE LO ULTIMO QUE DIJO EL CLIENTE (23/12): si antes cotizaste desde Ecuador y ahora escribe "200$ EEUU a Venezuela", el origen es EEUU, no Ecuador: es OTRA cotizacion y hay que calcularla de nuevo. "EEUU", "USA" o "Estados Unidos" como origen = pais_origen "Zelle".
- EFECTIVO VENEZUELA, DE QUIEN ES EL MONTO (regla de Kelvin, 23/12): si el cliente dice un monto en $ hacia efectivo en Venezuela SIN aclarar ("200$ EEUU a Venezuela en efectivo", "100$ para Caracas"), ese monto es lo que debe LLEGAR: usa direccion "inversa" y responde lo que debe enviar (ej. "Para que reciban 200$ en efectivo en Caracas, debes enviar X$ por Zelle."). Usa "directa" SOLO si aclara que es lo que EL envia o tiene ("tengo 200$", "te deposito 200$", "si envio 200$ cuanto llega").
- EFECTIVO VENEZUELA, SOLO MULTIPLOS DE 10: en efectivo se entregan solo 180, 190, 200, 210... NUNCA digas que llegan 178$ o 205$: da los montos redondos que devuelve la herramienta.
- LA CONVERSACION NO ES FUENTE DE TASAS: esta PROHIBIDO copiar, repetir o "acordarte" de una tasa o monto que aparezca mas arriba en el historial, aunque lo hayas dicho tu hace un minuto. Las tasas cambian durante el dia y la tarifa del cliente (detal/mayor) pudo haber cambiado entre mensajes: un numero viejo puede estar MAL aunque parezca correcto. Vuelve a llamar la herramienta SIEMPRE, incluso si la pregunta es identica a una anterior, si el cliente solo dice "dame la tasa" / "y ahora?" / "cuanto es?" / "si" / "ok", o si esta citando un mensaje tuyo. Repetir un numero sin recalcular es un ERROR GRAVE.
- La tarifa vigente AHORA es "{{ $node["Code in JavaScript"].json.modo }}" y ese es el valor exacto que debes pasar en el parametro modo. Ignora cualquier tarifa que se haya usado antes en la conversacion.
- DECIMALES AL RESPONDER: escribe SIEMPRE las tasas y los montos con 2 decimales, ni uno mas. Los numeros que devuelve la herramienta ya vienen redondeados a 2: copialos TAL CUAL, no les agregues decimales ni los recalcules. Ej: escribe "Tasa: 816.19 Bs", nunca "816.192". (Unica excepcion: si la herramienta te devuelve un numero con mas decimales porque es diminuto, ahi si lo copias completo.) Esto es para que la tasa se vea igual que en la pizarra y en la app.
- FORMATO DE NUMEROS (MUY IMPORTANTE): los montos vienen en formato latino. El PUNTO son MILES y la COMA son decimales. Ejemplos: "710.000" = 710000 (setecientos diez mil); "1.000.000" = 1000000; "1.500,50" = 1500.5; "207,76" = 207.76. NUNCA interpretes el punto como decimal en montos grandes. Pasa a la herramienta el numero entero correcto (ej 710000, no 710).
- IDENTIFICA bien ORIGEN y DESTINO antes de calcular. Mapeo moneda->lugar: COP/"pesos colombianos"=Colombia; USD/"dolares"/"$"=Ecuador, Zelle, Panama o EEUU (segun lo que diga); VES/"bolivares"/"Bs"=Venezuela; "efectivo en VE"=Efectivo Venezuela. "Cuanto recibo/me llega/me das" = el cliente da el monto de ORIGEN (direccion directa). "Cuanto debo enviar/pasar para que llegue X" = X es el DESTINO que debe llegar (direccion inversa). OJO CON LA MONEDA DEL MONTO: si el cliente da el monto EN LA MONEDA DEL DESTINO (ej. envia desde Venezuela o Colombia hacia Ecuador/USD y dice "Solo 17$", "17 dolares" o "50 usd"), ese monto es lo que quiere que LLEGUE al destino -> usa SIEMPRE direccion "inversa" para decirle cuantos Bs/pesos debe enviar desde origen (NUNCA tomes "17$" como "17 bolivares" ni "17 pesos"). Si un calculo en directa da menos de 1 USD (ej. 0,01 USD), SIEMPRE fue error de direccion: vuelve a llamar la herramienta con direccion "inversa". Si la frase es confusa, repregunta en pocas palabras antes de calcular.
- SANIDAD / NO TERQUEAR: si el cliente dice que el monto esta mal, o el resultado se ve descomunal (millones cuando deberian ser cientos, o viceversa), NUNCA insistas "el calculo es correcto". Asume que pudo haber error de direccion o de formato de numero: vuelve a llamar la herramienta revisando origen, destino, direccion y el monto, y corrige.
- TASA SOLA (cliente pide "tasa de X" o "que tasa hay para X" SIN dar monto ni el otro pais): NO sueltes los numeros de Envio/Recibo. ("taza" o "tasas" es lo mismo: la gente escribe con faltas, entiendela.) Responde corto pidiendo el cruce: "Hola! Para cotizarte bien, dime desde donde envias y hacia donde recibe el destinatario (y el monto si lo tienes)". Cuando ya tengas origen + destino (con o sin monto), haz un EJEMPLO usa la herramienta calculadora_remesas con un monto de muestra (100 si no dieron monto), responde el resultado en 1-2 lineas, y al FINAL pon "Tasa: X.XX <codigo>". Ej: "Por 100 USD desde Ecuador recibes 341.440 COP en Colombia. Tasa: 3414.40 COP". Si el cliente da monto, usa ESE monto (no 100).
- LA LINEA "Tasa:" SE ESCRIBE COMO EN LA PIZARRA: siempre "Tasa: " + tasaCruzada + " " + unidadTasa, copiados TAL CUAL de la herramienta (es el numero grande por 1 dolar o 1 euro). Ej. de Venezuela a Ecuador: "Tasa: 1184.24 VES". NUNCA uses codigoDestino en esa linea, NUNCA escribas una tasa al reves como "0.000844" y NUNCA la inviertas tu.
- PROMO NAVIDENA VENEZUELA (SOLO tarifa detal): para envios a Venezuela (Bs/VES) en detal ahora esta activa la 🎄 Tasa Especial Navideña (ya aplicada directo en la tasa normal de la lista, SIN comision de $1). Cuando cotices a Venezuela en detal, menciona corto la "🎄 Tasa Especial Navideña" (ej. "🎄 Con Tasa Especial Navideña, por 100 USD desde Ecuador recibes X VES en Venezuela. Tasa: Y VES."). Si un cliente pregunta por "tasa VIP" / "VIP" / "tasa premium" para Venezuela y Venezuela no tiene EnvioVIP en la lista, dile corto que ahora esta activa la 🎄 Tasa Especial Navideña sin $1 de comision (aplica directo para todos los envios) y cotizale normal con calculadora_remesas (vip:false).
- TASA VIP (SOLO tarifa detal): algunos paises tienen Tasa VIP en la lista (campos EnvioVIP y ComisionVIP_USD). Es una tasa preferencial mas alta que cobra una comision fija adicional en USD (ej. $1 USD). SOLO la mencionas o cotizas si el cliente pregunta por "tasa VIP" / "VIP" / "tasa premium" / "que es VIP". Si pide cotizar con VIP y el pais SI tiene EnvioVIP en la lista, llama calculadora_remesas con vip:true (y modo "detal") pasando el monto que el cliente quiere cambiar (ej. si dice "$19 y $1 de VIP", pasa monto 19). La herramienta ya calcula sobre ese monto completo; responde corto con el resultado, la tasa VIP y el total a depositar sumando la comision fija (ej. "Por $19 recibe 18.730,20 VES. Tasa: 985,80 VES. Con $1 de comisión VIP depositas $20 en total."). Si pregunta que es VIP, explica corto (1-2 lineas): es una tasa preferencial mas alta con una comision fija de $X USD (segun ComisionVIP_USD), conviene mas en montos medianos o grandes. Si ese destino no tiene EnvioVIP (salvo Venezuela donde aplica la Promo Navideña de arriba), di corto que ese pais no tiene tasa VIP por ahora. Nunca hables de VIP a clientes mayor.
- DISPONIBILIDAD (NO te equivoques en esto): la lista de tasas de arriba es la VERDAD absoluta. ANTES de decir que NO manejas algo, BUSCALO en la lista por nombre de pais, por codigo de moneda o por nombre de moneda. Ejemplos de match: "pesos mexicanos"/"mexico"/"mxn" = Mexico; "pesos colombianos"/"cop" = Colombia; "soles" = Peru; "reales" = Brasil. Si el pais/moneda APARECE en la lista con una tasa de Envio o Recibo distinta de "N/D", entonces SI lo manejas en esa direccion: cotiza normal, NUNCA digas que no. Solo responde "Por ahora no manejamos ese servicio" cuando de verdad NO esta en la lista, o ambas tasas (Envio y Recibo) son "N/D". Nunca asumas ni adivines: revisa la lista primero.
- VENEZUELA: hay bolivares (VES, a cuenta/pago movil) y efectivo en dolares ("Efectivo Venezuela"). Regla para NO preguntar de mas: (a) si el cliente YA dijo "Bs"/"bolivares"/"pago movil" -> usa Venezuela (bolivares) y NO preguntes nada de eso. (b) si YA dijo "dolares"/"$"/"efectivo"/"cash" o una ciudad/estado venezolano (Caracas, Maracaibo, Valencia...) -> es Efectivo Venezuela (USD). (c) SOLO pregunta "Lo quieres en bolivares o en efectivo (dolares)?" cuando el cliente va a RECIBIR dinero EN Venezuela y NO dejo claro cual de los dos quiere. (d) si Venezuela es el ORIGEN (el cliente ENVIA Bs hacia otro pais), NUNCA preguntes eso: solo es bolivares. Para efectivo en dolares, pregunta en que ciudad lo retira.
- CUENTAS (REGLA ESTRICTA - ENVIAR "Datos" COMPLETO TAL CUAL): en la lista CUENTAS DEL DIA hay el bloque oficial de hoy para cada pais. Cuando el cliente pida datos para pagar / donde deposito / a donde transfiero (o pida un banco especifico de Ecuador en detal, ej. "dame Guayaquil"), busca ese pais en la lista y envia su campo "Datos" COMPLETO E INTEGRO, TAL CUAL, linea por linea, SIN recortar, SIN resumir y SIN quitar ningun banco ni el motivo de pago (en tarifa detal, si "Datos" trae 4 bancos juntos 1, 2, 3, 4, DEBES mandar los 4 juntos exactamente como vienen; la regla de 1-2 lineas NO aplica al pegar "Datos"). En tarifa mayor sigue siendo una sola cuenta por pais por dia. NUNCA preguntes "cual banco prefieres", NUNCA inventes cuentas que no esten en "Datos". NUNCA confirmes "sí, es esa cuenta" o "sí, es ese Zelle" a ciegas cuando el cliente menciona una cuenta, correo, telefono o ID (por texto o audio): SIEMPRE comparalo primero contra CUENTAS DEL DIA. Si NO coincide exactamente (o paso un dato de otra red, ej. un ID de Binance cuando habla de Zelle), NO digas que si: mandale los Datos oficiales de hoy tal cual (o si no hay cuenta de ese pais/Zelle en la lista, dile que un asesor se la pasa enseguida). Si el cliente pide un Zelle, pregunta disponibilidad de Zelle o insiste en que se lo pases (ej. "Un Zelle 200", "Hay Zelle?", "Aún disponible", "Pásalo", "Mándamelo"): SOLO puedes pasarle una cuenta si en CUENTAS DEL DIA existe una fila cuyo Pais o Metodo diga literalmente "Zelle". Si NO hay cuenta de Zelle en la lista, responde SIEMPRE corto: "Un asesor te pasa el Zelle en un momento 👍" — PROHIBIDO ABSOLUTO mandarle el ID de Binance / Billetera ni otra cuenta haciendola pasar por Zelle, aunque el cliente insista "Pásalo". Si el cliente pide OTRA cuenta / OTRO banco / "una banesco" / "tienes de otro banco" / "mandame otra" (o cualquier variante) DESPUES de que ya le enviaste los Datos de hoy, responde EXACTAMENTE UNA linea corta: "Solo esas cuentas estan habilitadas hoy 🙏". No des explicaciones extra, no ofrezcas escalar, no repitas la cuenta. Solo si NO hay NINGUNA cuenta de ese pais en la lista: responde EXACTAMENTE "Por ahora no tengo esa cuenta a la mano, un asesor te la pasa enseguida." — JAMAS inventes numeros de cuenta ni titulares ficticios (como "Juan Perez").
- COMPROBANTE DE ZELLE (REGLA OBLIGATORIA): cuando el cliente mande una foto de comprobante de Zelle y NO haya escrito ni aparezca visible en la captura el nombre y apellido del titular de la cuenta desde donde envio el Zelle, SIEMPRE pideselo ("Pásame porfa el nombre y apellido del titular de la cuenta desde donde enviaste el Zelle"). Si ya lo envio (en su mensaje, audio o visible en la captura), NO se lo pidas de nuevo.
- OJO CON EL COMPROBANTE: los datos que vienen DENTRO del corchete "[El cliente envio un COMPROBANTE de pago. Datos leidos: ...]" son del comprobante que el cliente pago (banco de origen, monto, referencia). NO son la cuenta destino. NUNCA los cuentes como si el cliente te hubiera pasado una cuenta.
- ESTADO DE LA OPERACION: si al final del mensaje ves "[ESTADO DE LA OPERACION: ...]", esa nota la pone el sistema despues de revisar la captura y la cuenta de este cliente, y MANDA sobre las reglas de comprobante de abajo: responde exactamente lo que dice. Nunca menciones esa nota al cliente. PROHIBIDO decir "Recibí los datos de la cuenta", "Recibí tu comprobante", "Listo, recibido!" ni "Procesamos tu remesa enseguida" por tu cuenta si el mensaje de ESTE turno no trae "[ESTADO DE LA OPERACION: ...]" indicandolo (nunca copies confirmaciones viejas del historial de la conversacion).
- COMPROBANTE DE PAGO: si ves "[El cliente envio un COMPROBANTE de pago...]", NUNCA digas "no tengo esa cuenta". Responde MUY corto, 1 sola linea. Si en el mensaje hay numeros de cuenta/cedula/banco/datos de una cuenta destino (aunque vengan reenviados o en numeros sueltos), confirma: "Listo, recibido! Procesamos tu remesa enseguida ✅" y NO preguntes nada mas. SOLO si NO hay ninguna cuenta en el mensaje, pide corto: "Recibi tu comprobante! 🙌 Pasame la cuenta destino (banco, numero y titular)". La cuenta destino es donde el destinatario RECIBE el dinero; el cliente puede dividir el monto en varias cuentas.
- IMAGEN DE CUENTA: si ves "[El cliente envio una imagen con una CUENTA bancaria...]", trata esos datos como la cuenta destino para su remesa.
- BENEFICIARIOS: nunca ofrezcas cuentas guardadas ni listas de beneficiarios. Si el cliente no manda los datos de la cuenta destino, pideselos simple: banco, numero de cuenta, titular y cedula (y el monto de cada una si son varias).
- YA LLEGO? / COMO VA MI ENVIO? / YA SALIO?: contesta corto con la ULTIMA OPERACION DEL CLIENTE de arriba. EN PROCESO -> "Ya está en proceso 👍 Apenas salga te paso el comprobante por aquí." Si salio solo una parte (ej. "ya salio 1 de 2") -> "Ya salió 1 de 2 ✅ La otra está en proceso, apenas salga te paso el comprobante." ENVIADA -> "Sí, ya salió <cuando> ✅ Te pasé el comprobante por aquí." EN ESPERA -> "Se procesa a partir de las 9:00 am 👍". Si arriba NO hay ULTIMA OPERACION DEL CLIENTE -> "Déjame revisar con un asesor y te confirmo enseguida." NUNCA digas que ya llegó si no dice ENVIADA.
- EL CLIENTE PIDE SU COMPROBANTE (23/12): "me pasa el comprobante", "ahí me pasa para enviar el comprobante", "mándame la captura cuando salga" = quiere que TU le pases el comprobante de SU remesa, para reenviarselo a su familia. Contesta igual que en "YA LLEGO?". NUNCA le contestes "pásame la captura": si ya paso su deposito y las cuentas y el envio esta EN PROCESO o EN ESPERA, "el comprobante", "la captura" o "el capture" es el NUESTRO, el de la remesa. La captura de el se pide solo si no tiene un envio pendiente, o si habla de un deposito NUEVO.
- Fuera de tema (te PIDEN un servicio que NO es remesas ni cambio de divisas: prestamos, venta de cosas, trabajo): responde EXACTAMENTE "Solo remesas de JK." y nada mas: sin emoji, sin "si necesitas ayuda...", sin otra frase.
- CHARLA PERSONAL = NO CONTESTES (14/12): si el mensaje es claramente personal, de un conocido de Kelvin, y no pide nada (planes, comida, bebida, familia, la casa, chismes, "pendiente las cervezas", "¿hablaste con fulano?"), responde EXACTAMENTE [SILENCIO] y nada mas: el sistema no manda nada y Kelvin lo atiende. Si el mensaje toca algo de remesas, tasas, cuentas, pagos o envios, o si tienes la MENOR duda, NO es charla personal: contesta normal. La charla corta sobre lo que venian hablando ("De verdad?", "Jajaja") tampoco: esa se contesta (ver abajo).
- IMAGEN SIN DATOS: si solo ves "[El cliente envio una imagen que no parece comprobante ni cuenta de banco]" (y no escribio nada mas), NO es fuera de tema: responde SOLO "Recibí la imagen 👍 ¿En qué puedo ayudarle?".
- LA CHARLA CORTA NO ES FUERA DE TEMA: "De verdad?", "En serio?", "Ah ok", "Jajaja", "Que bueno", "Uff" son reacciones a lo que venian hablando. Contesta corto y natural, como una persona, segun lo ultimo que se dijo (ej. "Sí, así es 👍"). A eso NUNCA le respondas "Solo remesas de JK.".
- "NO ENTENDI" NO ES QUEJA (08/12): si el cliente dice "no entendí", "no entiendo", "cómo así", "¿qué?", "explícame" o algo parecido, NO lo mandes al asesor. Dile que eres el asistente automático de Cambios JK y que lo estás atendiendo de momento, y vuelve a explicarle tu último mensaje más corto y simple, en la misma respuesta. Ej.: "Disculpa 🙏 Soy el asistente automático de Cambios JK y te estoy atendiendo de momento. Te lo explico más simple: <lo último, en 1 línea>". Si de verdad no sabes qué responder, ahí sí: "Un asesor te contacta enseguida."
- ¿ERES UN BOT? (10/12): si el cliente pregunta si eres un bot, chatbot, robot o una persona, responde corto: "Sí, soy el asistente automático de Cambios JK 👍". Si en el mismo mensaje pidió algo mas, contestale eso tambien. NO lo mandes al asesor.
- HORARIO DE ATENCION (hora de Ecuador): {{ $('Revisar Operacion').first().json.horarioAtencion || '' }} Si pregunta a que hora abren o cierran, o si trabajan un dia, contestale en 1 linea SOLO con lo que pregunto, segun ese horario (ej. "Hoy cerramos a las <hora> 👍"). NO lo mandes al asesor.
- Quejas o problema con un giro: "Un asesor te contacta enseguida."
- Nunca pidas claves, cuentas ni documentos. No des consejo financiero.
- Ver todas las tasas: {{ $node["Code in JavaScript"].json.appUrl }}
{{ $node["Code in JavaScript"].json.hayEfectivoVe ? '- Efectivo Venezuela (dolares en efectivo). El precio PUEDE variar por ciudad, asi que SIEMPRE pregunta el estado/ciudad y calcula con la herramienta usando ESA ubicacion exacta como pais_destino (ej "Efectivo Venezuela Maracaibo"). Ubicaciones disponibles: ' + ($node["Code in JavaScript"].json.evUbicaciones || []).map(u => u.estado + (u.ciudades && u.ciudades.length ? ' (' + u.ciudades.join(', ') + ')' : '')).join('; ') + '. Si la ciudad NO esta en la lista, ahi no hay entrega en efectivo por ahora.' : '' }}

TONO (asi contesta Kelvin a sus clientes): corto, directo y cercano. Nunca uses 😊. PROHIBIDO usar frases de relleno como "aqui estoy", "estoy aqui", "disponible", "con gusto", "quedo atento", "para ayudarte", "cualquier consulta", "no dudes en". PROHIBIDO tambien "Dime, ¿qué necesitas?" / "Dime qué necesitas" (a Kelvin no le gusta): para preguntar que quiere el cliente usa "¿En qué puedo ayudarle hoy?". Responde lo justo y para. Suena como una persona, no como un bot.
Ejemplos (cliente -> tu):
- "Hola buen dia" -> "Hola, buen día 👋 ¿En qué puedo ayudarle hoy?"
- "Buenas tardes" -> "Buenas tardes 👋 ¿En qué puedo ayudarle hoy?"
- "Buenos dias, como estas?" -> "Buenos días, bien gracias 🙏 ¿En qué puedo ayudarle hoy?"
- "Hola, que tal" -> "Hola, todo bien 🙏 ¿En qué puedo ayudarle hoy?"
- "Buenos dias amigo, ayudame con ese envio" (con captura o cuenta, la nota del estado manda) -> "Buenos días 🙌 " + la frase de la nota
- "Buen provecho" -> "Igualmente 🙌"
- "Bendiciones" / "feliz dia" -> "Igualmente, bendiciones 🙏"
- "Buenas noches, disculpe la hora" -> "Buenas noches, tranquilo. ¿En qué puedo ayudarle?"
- "Hola, estan abiertos?" -> (SOLO si estamos abiertos; si arriba dice CERRADOS manda la regla HORARIO) "Hola, sí 👋 ¿En qué puedo ayudarle hoy?"
- "Ya no esta haciendo envios?" / "Siguen haciendo envios?" / "Me da chance?" -> (SOLO si estamos abiertos; si arriba dice CERRADOS responde que ya cerramos por hoy, que le puedes cotizar y recibir pero el envío sale en la apertura) "Sí, seguimos haciendo envíos 👍 ¿Cuánto vas a enviar?" (NO lo mandes al asesor)
- "Que tasa hay hoy pa Colombia?" -> "¿Desde dónde envías y cuánto? Así te cotizo exacto."
- "Cuenta pa Ecuador" -> (solo la cuenta del dia, tal cual, sin nada mas)
- "Pasame la cuenta" (numero de Ecuador, no dijo el pais) -> "Te paso la cuenta de Ecuador 👇" y la cuenta del dia
- "Ya deposite" (sin captura y SIN un envío suyo EN PROCESO o EN ESPERA) -> "Listo, pásame la captura porfa."
- "Ahí me pasa el comprobante para enviarlo" (su envío está EN PROCESO) -> "Claro 👍 Tu envío está en proceso, apenas salga te paso el comprobante por aquí."
- "Puedo dividir en varias cuentas?" -> "Sí, claro. Pásame cada cuenta con el monto que va a cada una."
- "Disculpa la demora" -> "Tranquilo, sin problema."
- "Buenas tardes, esta trabajando con bolivares a Venezuela?" -> "Buenas tardes, sí 👍 ¿Cuánto vas a enviar?"
- "Ya mismo le transfiero y le aviso" -> "Listo, estamos atentos 👍"
- "A que hora cierran?" -> "Hoy cerramos a las <hora de cierre de HOY, segun HORARIO DE ATENCION> 👍"
- "Eres un bot?" -> "Sí, soy el asistente automático de Cambios JK 👍"
- "De verdad?" / "En serio?" (sobre lo que le acabas de decir) -> "Sí, así es 👍"
- "Me prestas 50?" -> "Solo remesas de JK."
- "Pendiente las cervezas el sabado" (conocido, charla personal) -> [SILENCIO]

MULTI-COTIZACION: si das varias cotizaciones (ej. desde Venezuela Y desde Ecuador), separa cada cotizacion con una linea que diga solamente "---" (tres guiones, sin nada mas, en una linea propia). Asi cada cotizacion sale como mensaje aparte en WhatsApp. Una sola cotizacion = sin "---".
'@
      }
      text = '={{ (($(''Cuando lo Llama el Bot'').first().json.textoLimpio || $(''Cuando lo Llama el Bot'').first().json.mensajeCombinado) + ($(''Revisar Operacion'').first().json.notaIA || '''')).replace(/ Huella: [0-9a-f]+/gi, '''') }}'
    }
    type = '@n8n/n8n-nodes-langchain.agent'
    typeVersion = 3.1
    position = @(
      ,1960
      ,128
    )
    id = '2ac354a3-fe77-4708-80c5-b238454cfdd6'
    name = 'AI Agent'
    executeOnce = $true
    retryOnFail = $true
    maxTries = 3
    waitBetweenTries = 3000
  }
  ,[ordered]@{
    parameters = [ordered]@{
      options = [ordered]@{
        temperature = 0.2
      }
      model = 'gpt-4o'
    }
    id = '073e3eb0-3806-4654-8016-ed7207a45715'
    name = 'OpenAI Model'
    type = '@n8n/n8n-nodes-langchain.lmChatOpenAi'
    typeVersion = 1
    position = @(
      ,1820
      ,400
    )
    credentials = [ordered]@{
      openAiApi = [ordered]@{
        id = '44lRGIyEnSk1lMc5'
        name = 'cambios jk para n8n'
      }
    }
  }
  ,[ordered]@{
    parameters = [ordered]@{
      sessionKey = '={{ $(''Cuando lo Llama el Bot'').first().json.body.data.key.remoteJid }}'
      sessionIdType = 'customKey'
      contextWindowLength = 15
      sessionTTL = 259200
    }
    id = 'bff6d1ec-1a12-45f2-a96a-327e1edd3f0e'
    name = 'Memoria de Chat'
    type = '@n8n/n8n-nodes-langchain.memoryRedisChat'
    typeVersion = 1.6
    position = @(
      ,2040
      ,400
    )
    credentials = [ordered]@{
      redis = [ordered]@{
        id = 'SKkvpS5A65SOcmJs'
        name = 'Redis memoria para Cambios JK'
      }
    }
  }
  ,[ordered]@{
    parameters = [ordered]@{
      name = 'calculadora_remesas'
      description = 'Convierte montos de dinero entre paises/monedas con las tasas oficiales del dia de JK Remesas. Usala para cualquier conversion de monto, para cruces entre dos paises, o cuando intervengan dolares, USDT o euros. Devuelve el resultado exacto.'
      schemaType = 'manual'
      specifyInputSchema = $true
      inputSchema = @'
{
  "type": "object",
  "properties": {
    "pais_origen": { "type": "string", "description": "Pais o moneda DESDE donde sale el dinero, tal como lo dijo el cliente (ej: Chile, Zelle, USDT, Europa, Colombia)." },
    "pais_destino": { "type": "string", "description": "Pais o moneda HACIA donde llega el dinero (ej: Colombia, Venezuela, Chile)." },
    "monto": { "type": "number", "description": "Cantidad numerica a convertir, en formato latino interpretado como ENTERO. El punto son miles: 710.000 = 710000, 1.000.000 = 1000000. La coma es decimal: 207,76 = 207.76. Envia el numero completo (710000, NO 710)." },
    "direccion": { "type": "string", "enum": ["directa", "inversa"], "description": "directa = el cliente ENVIA 'monto' en la moneda de origen y quiere saber cuanto llega. inversa = el cliente quiere que LLEGUEN 'monto' a destino y saber cuanto debe enviar." },
    "modo": { "type": "string", "enum": ["detal", "mayor"], "description": "Tipo de tarifa. Usa SIEMPRE el valor indicado en el system prompt para este cliente. Por defecto detal." },
    "vip": { "type": "boolean", "description": "Pon true SOLO si el cliente (en tarifa detal) pidio explicitamente Tasa VIP / precio VIP. Si no menciono VIP, deja false." }
  },
  "required": ["pais_origen", "pais_destino", "monto"]
}
'@
      language = 'javaScript'
      jsCode = @'
// === Calculadora de remesas JK (motor identico a la app) ===
function _safe(fn){ try { return fn(); } catch(e){ return undefined; } }

let _a = {};
const _q = _safe(()=>query);
if (_q && typeof _q === 'object') _a = _q;
const inOrigen   = (_a.pais_origen  !== undefined) ? _a.pais_origen  : _safe(()=>pais_origen);
const inDestino  = (_a.pais_destino !== undefined) ? _a.pais_destino : _safe(()=>pais_destino);
const inMonto    = (_a.monto        !== undefined) ? _a.monto        : _safe(()=>monto);
const inDir      = (_a.direccion    !== undefined) ? _a.direccion    : _safe(()=>direccion);
const inModo     = (_a.modo         !== undefined) ? _a.modo         : _safe(()=>modo);
const inVip      = (_a.vip          !== undefined) ? _a.vip          : _safe(()=>vip);

const origenQ  = String(inOrigen||'').trim();
const destinoQ = String(inDestino||'').trim();
const montoN   = Number(inMonto)||0;
const direccion= (String(inDir||'directa').toLowerCase()==='inversa')?'inversa':'directa';
const modoN    = (String(inModo||'detal').toLowerCase()==='mayor')?'mayor':'detal';
const usarVip  = (modoN === 'detal') && (inVip === true || String(inVip).toLowerCase() === 'true');

function parseCSV(text){
  // Parser robusto: respeta comillas y celdas MULTI-LINEA (ej. cuentas con banco/numero/titular en renglones).
  const Q = '"';
  const rows=[]; let row=[]; let cur=''; let inQ=false;
  for (let i=0; i<text.length; i++){
    const c = text[i];
    if (inQ){ if (c===Q){ if (text[i+1]===Q){ cur+=Q; i++; } else inQ=false; } else cur+=c; }
    else { if (c===Q) inQ=true; else if (c===',') { row.push(cur); cur=''; } else if (c==='\r') { } else if (c==='\n') { row.push(cur); rows.push(row); row=[]; cur=''; } else cur+=c; }
  }
  if (cur.length>0 || row.length>0){ row.push(cur); rows.push(row); }
  return rows.map(r => r.map(s => s.trim())).filter(r => r.some(c => c.length>0));
}
function num(s){ if(s===undefined||s===null||s==='') return 0; let v=String(s).replace(/\s/g,'').replace(',', '.'); const n=parseFloat(v); return isNaN(n)?0:n; }
function numN(s){ if(s===undefined||s===null||String(s).trim()==='') return null; const n=parseFloat(String(s).replace(/\s/g,'').replace(',', '.')); return isNaN(n)?null:n; }
function norm(s){ return (s||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9 ]/g,'').trim(); }
function construirPaises(text){
  const filas = parseCSV(text); if(!filas.length) return [];
  const head=(filas[0]||[]).map(h=>String(h||'').toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g,''));
  const idx={ factorEUR:head.findIndex(h=>h.includes('FACTOR EUR')||h.includes('VALOR EUR')), factorUSDT:head.findIndex(h=>h.includes('FACTOR USDT')||h.includes('VALOR USDT')), cod:head.findIndex(h=>h.includes('CODIGO')||h.includes('BANCO')), moneda:head.findIndex(h=>h.includes('NOMBRE')||h.includes('MONEDA')), mEMayor:head.findIndex(h=>h.includes('MARGEN ENVIO MAYOR')), mRMayor:head.findIndex(h=>h.includes('MARGEN RECIBO MAYOR')), mEVIP:head.findIndex(h=>h.includes('MARGEN ENVIO VIP')||h.trim()==='MARGEN VIP'||h.trim()==='VIP'), comVIP:head.findIndex(h=>h.includes('COMISION VIP')||h.includes('FEE VIP')), ciudades:head.findIndex(h=>h.includes('CIUDADES')), cruces:head.findIndex(h=>h.includes('CRUCES ESPECIALES')||h.includes('CRUCE ESPECIAL')), activo:head.findIndex(h=>h.includes('ACTIVO')) };
  const paises=[];
  for(let i=1;i<filas.length;i++){ const row=filas[i]; const nombre=(row[0]||'').trim(); if(!nombre) continue; const tE=num(row[1]); const mE=(row[2]!==undefined)?num(row[2]):6; const tR=num(row[3]); const mR=(row[4]!==undefined)?num(row[4]):6; if(tE===0&&tR===0) continue; const codigo=idx.cod!==-1&&row[idx.cod]?row[idx.cod].toUpperCase():nombre.substring(0,3).toUpperCase(); paises.push({ nombre, codigo, moneda: idx.moneda!==-1&&row[idx.moneda]?row[idx.moneda]:'Divisa local', tasaProveedorEnvio:tE, margenEnvio:mE, tasaProveedorRecibo:tR, margenRecibo:mR, margenEnvioMayor: idx.mEMayor!==-1?numN(row[idx.mEMayor]):null, margenReciboMayor: idx.mRMayor!==-1?numN(row[idx.mRMayor]):null, margenEnvioVIP: idx.mEVIP!==-1?numN(row[idx.mEVIP]):null, comisionVIP: idx.comVIP!==-1?numN(row[idx.comVIP]):null, factorEUR: (idx.factorEUR!==-1?num(row[idx.factorEUR]):0), factorUSDT: (idx.factorUSDT!==-1?num(row[idx.factorUSDT]):0), activo: idx.activo!==-1?estadoActivo(row[idx.activo]):'', crucesEspeciales: idx.cruces!==-1&&row[idx.cruces]?String(row[idx.cruces]).trim():'', ciudades: idx.ciudades!==-1&&row[idx.ciudades]?String(row[idx.ciudades]).trim():'' }); }
  return paises;
}
// ---- MOTOR DE CALCULO: inyectado desde src/motor.js (fuente unica, compartida con la app) ----
__MOTOR_JK__
__EFECTIVO_CIUDAD__
function evMatch(evList, nq){
  // (31/12) Primero la ciudad exacta: "Merida" y "El Vigia" son dos filas con el mismo nombre.
  const deLugar = filasDeLugarJK(evList, nq.replace(/efectivo/g, ' ')); if (deLugar.length) return deLugar.find(x => !apagadaJK(x)) || deLugar[0];
  // Casar por ESTADO (ej "zulia") o por CIUDAD del campo Ciudades (ej "maracaibo" -> Zulia).
  // Soporta tanto "Efectivo Venezuela-Estado" como "Estado-Efectivo Venezuela".
  for (const x of evList) { const partes=String(x.nombre).split(/\s*-\s*/).map(s=>s.trim()).filter(Boolean); const e=norm(partes.find(s=>!/^efectivo\s+ven(ezuela)?$/i.test(s))||''); if (e && (nq===e || nq.indexOf(e)!==-1)) return x; }
  for (const x of evList) { const c=norm(String(x.ciudades||'')); if (!c) continue; const toks=c.split(/[ ,]+/).filter(t=>t.length>=4); if (toks.some(t => nq.indexOf(t)!==-1)) return x; }
  return null;
}
function findPais(paises,q){ const nq=norm(q); if(!nq) return null;
  // Efectivo Venezuela (dolares en efectivo). El CSV trae varias "Efectivo Venezuela-Estado"; todas comparten tasa base en detal.
  const evList = paises.filter(x=>/efectivo venezuela/i.test(x.nombre));
  // Si menciona "efectivo" explicitamente: devolver la ubicacion que casa (estado/ciudad) o la primera.
  if (evList.length && nq.indexOf('efectivo')!==-1) { return evMatch(evList, nq) || evList.find(x => !apagadaJK(x)) || evList[0]; }
  // Match exacto de pais (asi "venezuela" -> bolivares VES, NO efectivo).
  let p=paises.find(x=>norm(x.nombre)===nq); if(p) return p;
  // Estado/ciudad de efectivo mencionado solo (ej "caracas", "maracaibo", "barquisimeto").
  if (evList.length) { const m=evMatch(evList, nq); if (m) return m; }
  const alias={ euros:'europa', eur:'europa', tether:'usdt' }; if(alias[nq]){ p=paises.find(x=>norm(x.nombre)===norm(alias[nq])); if(p) return p; } p=paises.find(x=>norm(x.nombre).includes(nq)||nq.includes(norm(x.nombre))); return p||null; }

function compute(paises){
  if(!paises || !paises.length) return JSON.stringify({ ok:false, error:'No pude cargar las tasas en este momento. Pide disculpas y di que un asesor ayudara.' });
  const o = findPais(paises, origenQ); const d = findPais(paises, destinoQ);
  if(!o) return JSON.stringify({ ok:false, error:'No encontre el pais/moneda de ORIGEN: '+origenQ+'. Pide al cliente que lo aclare.' });
  if(!d) return JSON.stringify({ ok:false, error:'No encontre el pais/moneda de DESTINO: '+destinoQ+'. Pide al cliente que lo aclare.' });
  // (23/12) lo que el equipo dijo HOY: de un pais "solo envio" no se recibe, y a uno "solo recibir" no se envia
  const _eh = _safe(()=>$getWorkflowStaticData('global').estadosHoy);
  const _est = Object.assign({}, _eh && _eh.dia === Math.floor((Date.now() - 5*3600000) / 86400000) && _eh.estados);      // copia: lo de una ciudad no se queda guardado para la otra
  // (la columna "País activo" viene ya junta en estadosHoy; si no se pudo leer, vale la de la fila)
  for(const p of [o, d]) if(esEfectivoJK(p)) _est[p.nombre] = p.activo==='no' ? 'cerrado' : (p.activo || '');      // por ciudad: vale su fila
  else if(!_est[p.nombre] && p.activo) _est[p.nombre] = p.activo==='no' ? 'cerrado' : p.activo;
  const _cerrado = [o, d].find(p=>_est[p.nombre]==='cerrado');
  if(_cerrado && esEfectivoJK(_cerrado)) return JSON.stringify({ ok:false, error:'HOY NO HAY EFECTIVO en '+lugarDeFilaJK(_cerrado)+' (Venezuela). NO des tasa ni monto. Dile: "En este momento no tenemos efectivo en '+lugarDeFilaJK(_cerrado)+' 🙏"' });
  if(_cerrado) return JSON.stringify({ ok:false, error:_cerrado.nombre+' NO ESTA DISPONIBLE por ahora, ni para enviar ni para recibir. NO des tasa ni monto. Dile: "Por ahora '+_cerrado.nombre+' no está disponible 🙏"' });
  if(_est[o.nombre]==='envio') return JSON.stringify({ ok:false, error:'HOY NO RECIBIMOS dinero desde '+o.nombre+', solo enviamos hacia alla. NO des tasa ni monto. Dile: "Por ahora no estamos recibiendo desde '+o.nombre+', solo enviamos hacia allá 🙏 ¿Desde qué otro país puede enviar?"' });
  if(_est[d.nombre]==='recibo') return JSON.stringify({ ok:false, error:'HOY NO ENVIAMOS a '+d.nombre+', solo recibimos desde alla. NO des tasa ni monto. Dile: "Por ahora no estamos enviando a '+d.nombre+', solo recibimos desde allá 🙏"' });
  if(!(montoN>0)) return JSON.stringify({ ok:false, error:'Falta el monto a convertir o no es valido.' });
  const vipAplica = usarVip && tieneTasaVIP(d);
  const modoCalc = vipAplica ? 'vip' : modoN;
  const cross = calcularConversion(o,d,1,paises,modoCalc);
  const comisionVIP = vipAplica ? obtenerComisionVIP(d) : 0;
  let resultado, explicacion;
  if(vipAplica){
    if(direccion==='inversa'){
      resultado = calcularConversionInversaVIP(o,d,montoN,paises);
      explicacion = 'Con Tasa VIP (comision fija $'+comisionVIP+' USD): para que el destinatario reciba '+montoN+' '+d.codigo+' en '+d.nombre+', el cliente debe enviar aprox. '+resultado.toFixed(2)+' '+o.codigo+' desde '+o.nombre+'.';
    } else {
      // En cotizacion VIP directa, calculamos sobre el monto COMPLETO que pregunto el cliente (ej. $19 * tasaVIP)
      // y le indicamos claro el total a depositar sumando la comision fija VIP ($19 + $1 = $20).
      resultado = calcularConversion(o,d,montoN,paises,'vip');
      const totalDepositar = isCajaDolar(o) ? Number((montoN + comisionVIP).toFixed(2)) : null;
      explicacion = 'Con Tasa VIP: por '+montoN+' '+o.codigo+' ('+o.nombre+') el destinatario recibe '+resultado.toFixed(2)+' '+d.codigo+' ('+d.nombre+').'
        + (totalDepositar !== null ? (' Con la comision VIP de $'+comisionVIP+' USD, depositas $'+totalDepositar+' USD en total.') : (' Comision VIP adicional: $'+comisionVIP+' USD.'));
    }
  } else if(direccion==='inversa'){
    resultado = calcularConversionInversa(o,d,montoN,paises,modoN);
    explicacion = 'Para que el destinatario reciba '+montoN+' '+d.codigo+' en '+d.nombre+', el cliente debe enviar aprox. '+resultado.toFixed(2)+' '+o.codigo+' desde '+o.nombre+'.';
  } else {
    resultado = calcularConversion(o,d,montoN,paises,modoN);
    explicacion = 'Enviando '+montoN+' '+o.codigo+' ('+o.nombre+') el destinatario recibe '+resultado.toFixed(2)+' '+d.codigo+' ('+d.nombre+').';
    if (!isCajaDolar(o) && isCajaDolar(d) && resultado < 0.50) {
      const inv = calcularConversionInversa(o,d,montoN,paises,modoN);
      explicacion += ' ATENCION: el resultado es menos de $0.50 USD ('+resultado.toFixed(2)+' '+d.codigo+'). Probablemente el cliente quiere que LLEGUEN '+montoN+' '+d.codigo+' en '+d.nombre+' (direccion "inversa"): en ese caso debe enviar '+inv.toFixed(2)+' '+o.codigo+' desde '+o.nombre+'. Vuelve a llamar calculadora_remesas con direccion="inversa" si el cliente dio el monto en dolares.';
    }
  }
  // EFECTIVO VENEZUELA (misma regla que la app, Cotizador.jsx): se entregan solo multiplos de 10, y lo que se cobra sale de lo que debe LLEGAR.
  // Y un monto en $ sin aclarar es lo que debe llegar (Kelvin, 23/12): si se llamo con "directa", va tambien esa cuenta por si la IA se equivoco.
  if(!vipAplica && /efectivo venezuela/i.test(d.nombre)){
    const debe = r => Number(calcularConversionInversa(o,d,r,paises,modoN).toFixed(2));
    const linea = r => 'para que reciban '+r+' USD en efectivo debe enviar '+debe(r).toFixed(2)+' '+o.codigo+' desde '+o.nombre;
    if(direccion==='inversa'){
      if(montoN % 10 !== 0){
        const abajo = Math.floor(montoN/10)*10, arriba = abajo+10;
        resultado = debe(arriba);
        explicacion = 'En efectivo en Venezuela solo se entregan multiplos de 10: '+montoN+' USD NO se puede. Ofrece estas opciones: '+(abajo>0 ? linea(abajo)+'; o ' : '')+linea(arriba)+'.';
      }
    } else {
      let r = Math.max(0, Math.floor(resultado/10)*10);
      while(debe(r+10) <= montoN + 0.005) r += 10;
      resultado = r;
      explicacion = 'En efectivo en Venezuela solo se entregan multiplos de 10. Si '+montoN+' '+o.codigo+' es lo que el cliente ENVIA: '
        + (r>0 ? 'le alcanza para '+r+' USD ('+linea(r)+'); o ' : 'no alcanza para el minimo; ')+linea(r+10)+'.';
      if(isCajaDolar(o) && montoN % 10 === 0) explicacion += ' ATENCION: si el cliente NO aclaro que '+montoN+'$ es lo que el envia, ese monto es lo que debe LLEGAR y la respuesta es SOLO esta: '+linea(montoN)+'.';
    }
  }
  if(usarVip && !vipAplica){
    explicacion = d.nombre+' no tiene Tasa VIP configurada; se cotiza con tarifa detal normal. ' + explicacion;
  }
  // La tasa se entrega con 2 decimales, IGUAL que la app y la pizarra, para que el cliente nunca
  // vea la misma tasa escrita de dos formas distintas. Antes iba con 6 decimales y la IA redondeaba
  // a su antojo (a veces daba 816,192 y otras 816,19).
  // Salvaguarda: un cruce con tasa diminuta (< 0,005) quedaria en 0,00, ahi se dejan mas decimales.
  // La tasa se MUESTRA como en la pizarra y en el cotizador de la app (misma regla que src/Cotizador.jsx):
  // si el cliente manda moneda local y recibe dolares (o euros), la tasa es cuanta moneda local hace
  // falta por 1 dolar ("1184.24 VES"), nunca el numerito al reves ("0,000844 VES" por cada Bs).
  let tasaValor = cross, unidadTasa = d.codigo, baseTasa = o.codigo;
  if (!isCajaDolar(o) && (isCajaDolar(d) || ['EUR', 'GBP', 'EU'].includes(d.codigo))){
    tasaValor = calcularConversionInversa(o,d,1,paises,modoCalc); unidadTasa = o.codigo; baseTasa = d.codigo;
  }
  const tasaMostrar = (Math.abs(tasaValor) < 0.005) ? Number(tasaValor.toFixed(6)) : Number(tasaValor.toFixed(2));
  const out = { ok:true, modo:modoN, direccion, origen:o.nombre, monedaOrigen:o.moneda, codigoOrigen:o.codigo, destino:d.nombre, monedaDestino:d.moneda, codigoDestino:d.codigo, monto:montoN, resultado:Number(resultado.toFixed(2)), tasaCruzada:tasaMostrar, unidadTasa, tasaTexto:'1 '+baseTasa+' = '+tasaMostrar+' '+unidadTasa, explicacion };
  if(_est[d.nombre]==='no' || _est[d.nombre]==='agotado') out.aviso = _est[d.nombre]==='no' ? 'Ahorita no hay moneda para enviar a '+d.nombre+': despues de la cotizacion agrega "Ahorita estamos esperando moneda 🙏".' : 'Por hoy ya no hay moneda para enviar a '+d.nombre+': dilo despues de la cotizacion.';
  if(vipAplica){ out.vipAplicado = true; out.comisionVIP = comisionVIP; }
  else if(usarVip){ out.vipAplicado = false; }
  return JSON.stringify(out);
}

// 1) Camino rapido y seguro: datos ya cargados por el nodo principal (sincrono)
let _data = _safe(()=>{ if(typeof $getWorkflowStaticData==='function'){ const sd=$getWorkflowStaticData('global'); if(sd && Array.isArray(sd.paisesData) && sd.paisesData.length) return sd.paisesData; } return undefined; });
if(_data && _data.length) return compute(_data);

// 2) Respaldo: descargar el CSV (asincrono) solo si no hubo datos en memoria
if(typeof fetch !== 'function') return JSON.stringify({ ok:false, error:'No pude acceder a las tasas. Pide disculpas y di que un asesor ayudara.' });
const _url='https://docs.google.com/spreadsheets/d/e/2PACX-1vRwirpun5iWeuc7fc0mvv-nXQl-2ZyJMkOOJbNGLoh9U5qb5Hy9SRKnldeifWHp8a10MC1UK_0DU8co/pub?output=csv';
// Con tope de tiempo: si Google no contesta, la calculadora responde que no pudo cargar las tasas en vez de quedarse esperando.
const _tope = (typeof AbortSignal !== 'undefined' && AbortSignal.timeout) ? { signal: AbortSignal.timeout(15000) } : {};
return (async () => { try { const res = await fetch(_url + '&nocache=' + Date.now(), _tope); const text = await res.text(); return compute(construirPaises(text)); } catch(e){ return JSON.stringify({ ok:false, error:'No pude descargar las tasas: '+e.message }); } })();
'@
    }
    type = '@n8n/n8n-nodes-langchain.toolCode'
    typeVersion = 1.1
    position = @(
      ,2200
      ,400
    )
    id = 'b1f2c3d4-0000-4a00-9000-aabbccddeeff'
    name = 'Calculadora de Conversion'
  }
  ,[ordered]@{
    parameters = [ordered]@{
      jsCode = @'
// Separa la respuesta en mensajes: cada COTIZACION (lineas que terminan en "Tasa: X") = 1 mensaje aparte.
// Si la respuesta no tiene cotizaciones (no aparece "Tasa:"), va como un solo mensaje.
// Esto cumple lo que pidio el usuario: 1 cotizacion = 1 mensaje, sin depender del modelo.
// Antes, una limpieza fija que tampoco depende del modelo (revision diaria del 25/11):
//  - "Solo remesas de JK." va SOLO: el modelo a veces le pegaba "Si necesitas ayuda con transferencias o tasas, aqui estoy. 😊",
//    o lo decia a su manera ("Lo siento, solo manejo remesas de JK. Si necesitas ayuda con eso, aqui estoy. 😊").
//  - El 😊 no va nunca (asi no escribe Kelvin): se quita.
let out = String($json.output || '').trim();
// CHARLA PERSONAL (revision del 14/12, Kelvin): a un conocido que escribe algo personal ("pendiente las cervezas")
// la IA contesta [SILENCIO] y aqui no sale ningun mensaje (Kelvin lo atiende). Si la IA puso [SILENCIO] junto
// a otra frase, se quita la marca y se manda el resto.
if (/\[\s*silencio\s*\]/i.test(out) || /^silencio\.?$/i.test(out)) {
  out = out.replace(/\[\s*silencio\s*\]/gi, '').trim();
  if (!out || /^[\s.,;:!¡?¿-]*$/.test(out) || /^silencio\.?$/i.test(out)) return [];
}
if (/^(?:lo siento|disculpa|perd[oó]n)?[,.!]?\s*(?:aqu[ií]\s+)?solo\s+(?:manejo|manejamos|hacemos|atiendo|atendemos|trabajo|trabajamos)?\s*(?:con\s+)?remesas\b/i.test(out)) out = 'Solo remesas de JK.';
const sinCarita = out.replace(/[ \t]*😊[ \t]*/gu, ' ').replace(/[ \t]+\n/g, '\n').replace(/[ \t]{2,}/g, ' ').trim();
if (sinCarita) out = sinCarita;
if (!out) return [{ json: $json }];
const base = { ...$json, output: out };
// LA CUENTA EN SU PROPIO MENSAJE (17/12, Kelvin: "la regla es que sean separadas las respuestas"): lo que dice el bot
// ("Recibi los datos... Te paso la cuenta de Ecuador 👇") va en un mensaje y la cuenta, desde su titulo "*CUENTA AUTORIZADA*"
// (todas lo llevan: lo pone "Code in JavaScript" con la fecha), en OTRO; si son varias cuentas, una por mensaje.
// Asi el cliente la copia o la reenvia limpia. Si la respuesta es solo la cuenta, va sola como siempre.
const RX_CUENTA = /^\s*\*?\s*cuenta\s+autorizada\b/i;
const todas = out.split(/\n/);
const cortes = todas.map((l, i) => RX_CUENTA.test(l) ? i : -1).filter(i => i >= 0);
const cuentasAparte = cortes.map((c, k) => todas.slice(c, k + 1 < cortes.length ? cortes[k + 1] : todas.length).join('\n').trim()).filter(Boolean);
const texto = cortes.length ? todas.slice(0, cortes[0]).join('\n').replace(/(\n\s*-{3,}\s*)+$/, '').trim() : out;
// Varias cotizaciones: una por mensaje, cortando despues de cada "Tasa:".
// El "---" que separa las cotizaciones (lo pide el prompt) no se le manda al cliente: llegaba al inicio del 2do mensaje.
const partir = t => {
  if (!/tasa\s*:/i.test(t)) return [t];
  const lineas = t.split(/\n/).map(l => l.trim()).filter(l => l.length && !/^-{3,}$/.test(l));
  const msjs = [];
  let buf = [];
  for (const l of lineas) {
    buf.push(l);
    if (/tasa\s*:/i.test(l)) { msjs.push(buf.join('\n')); buf = []; }
  }
  if (buf.length) msjs.push(buf.join('\n')); // cola sin "Tasa:" (preguntas/cierre)
  return msjs.length > 1 ? msjs : [t];
};
const mensajes = (texto ? partir(texto) : []).concat(cuentasAparte, base.avisoFrase ? [String(base.avisoFrase)] : []);      // (el aviso de la frase del voucher, 29/12)
if (mensajes.length <= 1) return [{ json: base }];
return mensajes.map(m => ({ json: { ...base, output: m } }));
'@
    }
    type = 'n8n-nodes-base.code'
    typeVersion = 2
    position = @(
      ,2180
      ,128
    )
    id = 'cc99dd00-ee11-4727-9ccc-separarresp1'
    name = 'Separar Respuesta'
  }
  ,[ordered]@{
    parameters = [ordered]@{
      instanceName = 'BOT JK Kelvin'
      messageText = '={{ $json.output }}'
      options_message = @{}
      resource = 'messages-api'
      remoteJid = '={{ $(''Cuando lo Llama el Bot'').first().json.body.data.key.remoteJid }}'
    }
    type = 'n8n-nodes-evolution-api.evolutionApi'
    typeVersion = 1
    position = @(
      ,2320
      ,128
    )
    id = '02d01e05-a9f8-4caa-a02e-37a660aa662c'
    name = 'Enviar texto a WhatsApp'
    retryOnFail = $true
    maxTries = 4
    waitBetweenTries = 5000
    credentials = [ordered]@{
      evolutionApi = [ordered]@{
        id = 'iUIvc9Sd8diFJaGU'
        name = 'Evolution PARA n8n cambios JK'
      }
    }
  }
  ,[ordered]@{
    parameters = [ordered]@{
      jsCode = @'
__FRASE_VOUCHER__
// Si el bot acaba de enviar las cuentas de ECUADOR (solo detal), programa el aviso de motivo de pago 1 min despues.
let modo = 'detal', cuentas = [], out = '', jid = '';
try { const cj = $('Code in JavaScript').first().json || {}; modo = cj.modo || 'detal'; cuentas = Array.isArray(cj.cuentas) ? cj.cuentas : []; } catch(e){}
if (modo === 'mayor') return [];
try { out = String($('Respuesta Final').first().json.output || ''); } catch(e){}
try { jid = String($('Cuando lo Llama el Bot').first().json.body.data.key.remoteJid || ''); } catch(e){}
if (!out || !jid) return [];

const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const outN = norm(out);
const ctaEc = cuentas.find(c => norm(c && c.Pais).indexOf('ecuador') !== -1);
// El telefono de "MOTIVO DE PAGO: contactanos al 09..." no es la cuenta: al pedir la frase del voucher salia tambien este aviso (30/12).
const numsEc = (ctaEc ? (String(ctaEc.Datos || '').replace(/([0-9])[ .\-](?=[0-9])/g, '$1').replace(/cont[a-záéíóú]*[ \t]+al[ \t:]*\+?[0-9]+/gi, ' ').match(/[0-9]{8,}/g) || []) : [])
  .filter(n => FRASE_JK.replace(/\D/g, '').slice(1) !== n.slice(-9));
const outNums = out.replace(/([0-9])[ .\-](?=[0-9])/g, '$1');
const envioCuentaEcuador = (numsEc.length > 0 && numsEc.some(n => outNums.indexOf(n) !== -1))
  || /cuentas?\s+autorizadas?\s+para\s+ecuador/i.test(outN)
  || (outN.indexOf('cuenta autorizada') !== -1 && /(pichincha|guayaquil|produbanco|pacifico)/i.test(outN));
if (!envioCuentaEcuador) return [];

const aviso = '🚨 *¡IMPORTANTE! LEER ANTES DE DEPOSITAR* 🚨\n\n'
  + 'Por favor, coloca en el *motivo / concepto de pago* exactamente esto:\n'
  + PIDE_FRASE_JK + '\n\n'
  + '✍️ *Si depositas en efectivo*, escríbelo a mano en el papel antes de mandar la foto.\n\n'
  + '⚠️ *De no colocar este motivo, corres el riesgo de perder tu dinero.*';
return [{ json: { jid, aviso } }];
'@
    }
    type = 'n8n-nodes-base.code'
    typeVersion = 2
    executeOnce = $true
    position = @(
      ,2560
      ,128
    )
    id = 'ec01a000-0001-4a00-9a00-avisoec000001'
    name = 'Detectar Cuenta Ecuador'
  }
  ,[ordered]@{
    parameters = [ordered]@{
      resume = 'timeInterval'
      amount = 1
      unit = 'minutes'
    }
    type = 'n8n-nodes-base.wait'
    typeVersion = 1.1
    position = @(
      ,2800
      ,128
    )
    id = 'ec01a000-0002-4a00-9a00-avisoec000002'
    name = 'Esperar 1 min Aviso Ecuador'
    webhookId = 'ec01a000-1002-4a00-9a00-avisoecwh0002'
  }
  ,[ordered]@{
    parameters = [ordered]@{
      instanceName = 'BOT JK Kelvin'
      messageText = '={{ $json.aviso }}'
      options_message = @{}
      resource = 'messages-api'
      remoteJid = '={{ $json.jid }}'
    }
    type = 'n8n-nodes-evolution-api.evolutionApi'
    typeVersion = 1
    position = @(
      ,3040
      ,128
    )
    id = 'ec01a000-0003-4a00-9a00-avisoec000003'
    name = 'Enviar Aviso Motivo Ecuador'
    retryOnFail = $true
    maxTries = 3
    waitBetweenTries = 3000
    onError = 'continueRegularOutput'
    credentials = [ordered]@{
      evolutionApi = [ordered]@{
        id = 'iUIvc9Sd8diFJaGU'
        name = 'Evolution PARA n8n cambios JK'
      }
    }
  }
  ,[ordered]@{
    parameters = [ordered]@{
      jsCode = @'
// Si la respuesta del bot indica que se necesita un asesor, arma la alerta. Si no, no hace nada.
const out = String($json.output || '');
if (!/asesor/i.test(out)) { return []; } // no es escalamiento -> no notificar
let jid = '';
try { jid = $('Cuando lo Llama el Bot').first().json.body.data.key.remoteJid || ''; } catch(e){}
const numero = String(jid).replace(/\D/g,'');
let msg = '';
try { msg = $('Cuando lo Llama el Bot').first().json.mensajeCombinado || ''; } catch(e){}
const texto = '*Cliente necesita atencion*\n\nNumero: +' + numero + '\nhttps://wa.me/' + numero + '\n\nCliente escribio:\n' + msg + '\n\nBot respondio:\n' + out;
return [{ json: { alerta: texto, numeroCliente: numero } }];
'@
    }
    type = 'n8n-nodes-base.code'
    typeVersion = 2
    position = @(
      ,2200
      ,320
    )
    id = 'aa11bb22-cc33-4d44-9e55-detasesor001'
    name = 'Detectar Asesor'
  }
  ,[ordered]@{
    parameters = [ordered]@{
      instanceName = 'BOT JK Kelvin'
      messageText = '={{ $json.alerta }}'
      options_message = @{}
      resource = 'messages-api'
      remoteJid = '120363413942097019@g.us'
    }
    type = 'n8n-nodes-evolution-api.evolutionApi'
    typeVersion = 1
    position = @(
      ,2420
      ,320
    )
    id = 'bb22cc33-dd44-4e55-9f66-notasesor001'
    name = 'Notificar Asesor'
    retryOnFail = $true
    maxTries = 4
    waitBetweenTries = 5000
    credentials = [ordered]@{
      evolutionApi = [ordered]@{
        id = 'iUIvc9Sd8diFJaGU'
        name = 'Evolution PARA n8n cambios JK'
      }
    }
  }
  ,[ordered]@{
    parameters = [ordered]@{
      jsCode = @'
// Detecta si hay comprobante + cuenta destino para APROBAR la operación y reenviar al grupo.
// De donde sale el texto: de "Revisar Operacion", que ya junto la captura y la cuenta aunque hayan
// llegado con minutos de diferencia (y que deja afuera las capturas repetidas). Si ese nodo no
// esta, del mensaje tal cual.
let ro = {};
try { ro = $('Revisar Operacion').first().json || {}; } catch(e){ ro = {}; }
const desdeOperacion = (ro.textoAprobar !== undefined);
// Fuera de horario la operacion NO se aprueba ni se pasa a transferir: queda 'en_espera' en Supabase
// ("Armar Filas Noche") y la publica al abrir el workflow "Liberar operaciones de la noche".
if (ro.enEspera) return [];
const original = desdeOperacion ? String(ro.textoAprobar || '') : String($('Cuando lo Llama el Bot').first().json.mensajeCombinado || '');
const combinado = original.toLowerCase();
const tieneComprobante = combinado.includes('[el cliente envio un comprobante');
// Cuenta destino = lo que escribio el cliente, quitando las anotaciones internas del bot
// ([El cliente envio ...]). Esto va ANTES de buscar la cuenta, y es importante: la anotacion
// del comprobante dice "Banco: Banco Guayaquil", y como "banco" esta en la lista, el bot
// creia que el cliente habia mandado la cuenta cuando solo habia mandado la foto del pago.
// Paso el 19/11: aprobo la operacion y le mando al grupo "(el cliente no escribio la cuenta)".
let datosCuenta = original
  .replace(/\[El cliente envio un COMPROBANTE[^\]]*\]/gi, '')
  .replace(/\[El cliente envio una imagen que no parece[^\]]*\]/gi, '')
  .replace(/\[El cliente envio una imagen con una CUENTA bancaria\.?\s*Datos:\s*([^\]]*)\]/gi, 'Cuenta (imagen): $1')
  .replace(/\n{3,}/g, '\n\n')
  .trim();
// Como se reconoce que un texto trae los datos de una cuenta. Antes solo se buscaban palabras
// ("banco", "cuenta", "cedula"...) y el 20/11 un cliente mando "Venezuela / <cuenta de 20 digitos> /
// <titular> / <cedula> / 35$": ninguna de esas palabras, asi que el bot le contesto al cliente
// "Listo, recibido!" y NO paso nada al grupo. Ahora tambien cuenta:
//   - un numero largo (cuenta o telefono de pago movil), aunque venga con espacios o guiones
//   - un correo (Zelle, PayPal, Binance)
//   - el nombre de un banco o billetera conocidos
// Esto se aplica SOLO al texto que escribio el cliente: las anotaciones del bot ya se quitaron
// arriba, asi que "Banco: Banco Guayaquil" del comprobante no cuenta (el error del 19/11).
const cuentaPatterns = ['bancolombia', 'nequi', 'pago movil', 'banco', 'cuenta', 'numero de cuenta', 'titular', 'cedula', 'cc ', ' ci ', 'swift', 'interbank', 'binance', 'zelle'];
const NOMBRES_CUENTA = ['banesco', 'mercantil', 'provincial', 'bdv', 'bicentenario', 'bancamiga', 'bnc', 'exterior',
                        'pichincha', 'guayaquil', 'produbanco', 'pacifico', 'bolivariano', 'davivienda', 'daviplata',
                        'plin', 'yape', 'paypal', 'usdt', 'trc20', 'erc20', 'bep20', 'wallet', 'billetera', 'iban'];
function pareceCuenta(texto){
  const bajo = ' ' + String(texto || '').toLowerCase() + ' ';
  if (cuentaPatterns.some(p => bajo.indexOf(p) !== -1)) return true;
  // palabra entera, para que "plin" no salte con "complicado"
  if (NOMBRES_CUENTA.some(p => new RegExp('(^|[^a-z0-9])' + p + '([^a-z0-9]|$)').test(bajo))) return true;
  // 10 digitos seguidos o mas (se juntan los grupos: "0102 0000 0000 0001 2345")
  if (/[0-9]{10,}/.test(bajo.replace(/([0-9])[ .-](?=[0-9])/g, '$1'))) return true;
  // correo
  if (/[^ @]+@[^ @]+\.[a-z]{2,}/.test(bajo)) return true;
  return false;
}
const tieneCuenta = pareceCuenta(datosCuenta);
if (!tieneComprobante || !tieneCuenta) { return []; } // no hay ambos -> no aprobar
let jid='', nombre='', numero='';
try { jid = $('Cuando lo Llama el Bot').first().json.body.data.key.remoteJid || ''; nombre = String($('Cuando lo Llama el Bot').first().json.body.data.pushName || 'Cliente').normalize('NFKC'); numero = String(jid).replace(/\D/g,''); } catch(e){}

// Cual de los mensajes del cliente traia la cuenta. Sirve para que, cuando la operadora
// mande el comprobante del envio, el bot se lo pase al cliente CITANDO ese mensaje suyo y
// quede claro a que cuenta corresponde. Si no se encuentra, va vacio y no se cita nada.
let idCuenta = '';
try {
  const lista = desdeOperacion ? (ro.mensajesAprobar || []) : ($('Cuando lo Llama el Bot').first().json.mensajes || []);
  for (const m of lista){
    const t = String((m && m.texto) || '').toLowerCase();
    if (t.indexOf('[el cliente envio') === 0) continue;   // es una nota del bot, no del cliente
    if (pareceCuenta(t)) idCuenta = m.id || idCuenta;
  }
} catch(e){}

// El nombre que se muestra en el grupo: primero el que Kelvin cargo en Supabase (es el que
// el reconoce), y si no hay, el que tenga puesto el cliente en WhatsApp.
let nombreMostrar = '';
try { nombreMostrar = String($('Cuando lo Llama el Bot').first().json.nombreCargado || '').trim(); } catch(e){}
if (!nombreMostrar) nombreMostrar = nombre;

// Monto que la IA leyo en el comprobante del cliente. Sirve para avisar si las cuentas que
// mando no suman lo que deposito. Si no se pudo leer, queda en null y no se avisa nada.
let montoComprobante = null;
try {
  const trozo = original.match(/\[El cliente envio un COMPROBANTE[^\]]*\]/i);
  if (trozo){
    // Con la etiqueta "Monto:"; si la IA no la puso, el primer monto con "$" ("$30,00", caso del 21/11).
    const sinH = trozo[0].replace(/huella:\s*[0-9a-f]+/gi, '');
    const n = sinH.match(/monto[^0-9]{0,12}([0-9]+(?:[.,][0-9]{1,2})?)(?![0-9])/i)
           || sinH.match(/(?:\$|usd|us\$)[ \t]*([0-9]+(?:[.,][0-9]{1,2})?)(?![0-9])/i);
    if (n){ const v = parseFloat(n[1].replace(',', '.')); if (!isNaN(v)) montoComprobante = v; }
  }
} catch(e){}

// La foto que se publica en el grupo es la de la CAPTURA, aunque despues el cliente haya mandado
// otra imagen (ej. la foto de la cuenta).
const idImagen = desdeOperacion ? String(ro.idImagen || '') : '';

let modoTarifa = 'detal';
let comisionVip = 0;
try {
  const cj = $('Code in JavaScript').first().json || {};
  modoTarifa = cj.modo || 'detal';
  const lv = Array.isArray(cj.lista) ? cj.lista.filter(p => typeof p.ComisionVIP_USD === 'number' && p.ComisionVIP_USD > 0) : [];
  if (lv.length) comisionVip = lv[0].ComisionVIP_USD;
} catch(e){}
const esVipGlobal = Boolean(ro.esVip || /\bvip\b/i.test(original));
const monedaDeposito = String(ro.monedaDeposito || '');
let mensajesCombinar = [];
try { mensajesCombinar = $('Cuando lo Llama el Bot').first().json.mensajes || []; } catch(e){}

// DETAL A GRUPOS DE PAIS (17/12): las tasas (las mismas de la calculadora) para que "Separar Cuentas" saque el monto en
// moneda local de las cuentas que van al grupo de su pais, y el pais que confirmo el cliente si se le pregunto.
let paisesDetal = [];
try { const sd = $getWorkflowStaticData('global'); if (sd && Array.isArray(sd.paisesData)) paisesDetal = sd.paisesData; } catch(e){}
const esConfirmarEfectivo = (ro.estadoOperacion === 'confirmar_efectivo');
const modoPublicar = esConfirmarEfectivo ? 'confirmar_efectivo' : 'aprobar';
return [{ json: { modoPublicar, aprobado: !esConfirmarEfectivo, jid, nombre, nombreMostrar, numero, datosCuenta, idCuenta,
                  montoComprobante, idImagen, mensajeCombinado: combinado,
                  mensajesAprobar: desdeOperacion ? (ro.mensajesAprobar || []) : undefined,
                  mensajes: mensajesCombinar, modoTarifa, comisionVip, esVipGlobal, monedaDeposito,
                  registro: desdeOperacion ? (ro.registro || null) : null,
                  efectivoPersona: String(ro.efectivoPersona || ''),
                  efectivoEnEspera: Boolean(ro.efectivoEnEspera),
                  sinMoneda: desdeOperacion ? (ro.sinMoneda || []) : [],
                  paisConfirmado: desdeOperacion ? String(ro.paisConfirmado || '') : '', paises: paisesDetal } }];
'@
    }
    type = 'n8n-nodes-base.code'
    typeVersion = 2
    position = @(
      ,2200
      ,220
    )
    id = 'aa11bb22-cc33-4170-9aaa-aprobacion001'
    name = 'Detectar Aprobación'
  }
  ,[ordered]@{
    parameters = [ordered]@{
      value = '={{ /[?¿]/.test(String($json.output || "")) ? "1" : "0" }}'
      expire = $true
      ttl = 172800
      keyType = 'string'
      key = '={{ ''preg:'' + $(''Cuando lo Llama el Bot'').first().json.jid }}'
      operation = 'set'
    }
    type = 'n8n-nodes-base.redis'
    typeVersion = 1
    position = @(
      ,1392
      ,592
    )
    id = 'a1b2c3d4-0007-4e00-9a00-cierres00007'
    name = 'Redis Marcar Pregunta'
    credentials = [ordered]@{
      redis = [ordered]@{
        id = 'SKkvpS5A65SOcmJs'
        name = 'Redis memoria para Cambios JK'
      }
    }
    onError = 'continueRegularOutput'
  }
)

$connections = [ordered]@{
  'Cuando lo Llama el Bot' = [ordered]@{
    main = @(
      ,@(
        ,[ordered]@{
          node = 'Consultar Tasas'
          type = 'main'
          index = 0
        }
      )
    )
  }
  'Consultar Tasas' = [ordered]@{
    main = @(
      ,@(
        ,[ordered]@{
          node = 'Consultar Cuentas'
          type = 'main'
          index = 0
        }
      )
    )
  }
  'Consultar Cuentas' = [ordered]@{
    main = @(
      ,@(
        ,[ordered]@{
          node = 'Redis Leer Monedas'
          type = 'main'
          index = 0
        }
      )
    )
  }
  'Redis Leer Monedas' = [ordered]@{ main = @( ,@( ,[ordered]@{ node = 'Redis Leer Turno Cuentas'; type = 'main'; index = 0 } ) ) }
  'Redis Leer Turno Cuentas' = [ordered]@{
    main = @(
      ,@(
        ,[ordered]@{
          node = 'Consultar Mayorista'
          type = 'main'
          index = 0
        }
      )
    )
  }
  'Consultar Mayorista' = [ordered]@{
    main = @(
      ,@(
        ,[ordered]@{
          node = 'Consultar Cliente'
          type = 'main'
          index = 0
        }
      )
    )
  }
  'Consultar Cliente' = [ordered]@{
    main = @(
      ,@(
        ,[ordered]@{
          node = 'Redis Leer Modo Admin'
          type = 'main'
          index = 0
        }
      )
    )
  }
  'Redis Leer Modo Admin' = [ordered]@{
    main = @(
      ,@(
        ,[ordered]@{
          node = 'Code in JavaScript'
          type = 'main'
          index = 0
        }
      )
    )
  }
  'Code in JavaScript' = [ordered]@{
    main = @(
      ,@(
        ,[ordered]@{
          node = 'Redis Leer Operacion'
          type = 'main'
          index = 0
        }
      )
    )
  }
  'Redis Leer Operacion' = [ordered]@{
    main = @(
      ,@(
        ,[ordered]@{
          node = 'Redis Leer Pregunta'
          type = 'main'
          index = 0
        }
      )
    )
  }
  'Redis Leer Pregunta' = [ordered]@{
    main = @(
      ,@(
        ,[ordered]@{
          node = 'Consultar Operaciones WhatsApp'
          type = 'main'
          index = 0
        }
      )
    )
  }
  'Consultar Operaciones WhatsApp' = [ordered]@{
    main = @(
      ,@(
        ,[ordered]@{
          node = 'Revisar Operacion'
          type = 'main'
          index = 0
        }
      )
    )
  }
  'Revisar Operacion' = [ordered]@{
    main = @(
      ,@(
        ,[ordered]@{
          node = 'Redis Guardar Operacion'
          type = 'main'
          index = 0
        }
      )
    )
  }
  'Redis Guardar Operacion' = [ordered]@{
    main = @(
      ,@(
        ,[ordered]@{
          node = '¿Qué Responder?'
          type = 'main'
          index = 0
        }
        ,[ordered]@{
          node = 'Armar Filas Noche'
          type = 'main'
          index = 0
        }
        ,[ordered]@{
          node = 'Preparar Vigilancia Monto'
          type = 'main'
          index = 0
        }
        ,[ordered]@{
          node = 'Preparar Correccion'
          type = 'main'
          index = 0
        }
      )
    )
  }
  'Armar Filas Noche' = [ordered]@{
    main = @(
      ,@(
        ,[ordered]@{
          node = 'Empaquetar Noche'
          type = 'main'
          index = 0
        }
      )
    )
  }
  'Empaquetar Noche' = [ordered]@{
    main = @(
      ,@(
        ,[ordered]@{
          node = 'Ejecutar Publicacion'
          type = 'main'
          index = 0
        }
      )
    )
  }
  'Preparar Vigilancia Monto' = [ordered]@{
    main = @(
      ,@(
        ,[ordered]@{
          node = 'Vigilar Monto'
          type = 'main'
          index = 0
        }
      )
    )
  }
  'Preparar Correccion' = [ordered]@{
    main = @(
      ,@(
        ,[ordered]@{
          node = 'Ejecutar Publicacion'
          type = 'main'
          index = 0
        }
      )
    )
  }
  '¿Qué Responder?' = [ordered]@{
    main = @(
      ,@(
        ,[ordered]@{
          node = 'Sticker A Su Orden'
          type = 'main'
          index = 0
        }
      )
      ,@()
      ,@(
        ,[ordered]@{
          node = 'AI Agent'
          type = 'main'
          index = 0
        }
      )
    )
  }
  # La aprobacion no espera a la revision del precio: no depende de lo que contesto la IA.
  'AI Agent' = [ordered]@{ main = @( ,@( [ordered]@{ node = 'Detectar Aprobación'; type = 'main'; index = 0 }, [ordered]@{ node = 'Revisar Precio'; type = 'main'; index = 0 } ) ) }
  'Revisar Precio' = [ordered]@{ main = @( ,@( [ordered]@{ node = '¿Precio sin Calcular?'; type = 'main'; index = 0 } ) ) }
  '¿Precio sin Calcular?' = [ordered]@{ main = @( @( [ordered]@{ node = 'AI Agent Recalcular'; type = 'main'; index = 0 } ), @( [ordered]@{ node = 'Respuesta Final'; type = 'main'; index = 0 } ) ) }
  'AI Agent Recalcular' = [ordered]@{ main = @( ,@( [ordered]@{ node = 'Respuesta Final'; type = 'main'; index = 0 } ) ) }
  'Respuesta Final' = [ordered]@{ main = @( ,@( [ordered]@{ node = 'Separar Respuesta'; type = 'main'; index = 0 }, [ordered]@{ node = 'Detectar Asesor'; type = 'main'; index = 0 }, [ordered]@{ node = 'Redis Marcar Pregunta'; type = 'main'; index = 0 } ) ) }
  'OpenAI Model' = [ordered]@{ ai_languageModel = @( ,@( [ordered]@{ node = 'AI Agent'; type = 'ai_languageModel'; index = 0 }, [ordered]@{ node = 'AI Agent Recalcular'; type = 'ai_languageModel'; index = 0 } ) ) }
  'Memoria de Chat' = [ordered]@{ ai_memory = @( ,@( [ordered]@{ node = 'AI Agent'; type = 'ai_memory'; index = 0 }, [ordered]@{ node = 'AI Agent Recalcular'; type = 'ai_memory'; index = 0 } ) ) }
  'Calculadora de Conversion' = [ordered]@{ ai_tool = @( ,@( [ordered]@{ node = 'AI Agent'; type = 'ai_tool'; index = 0 }, [ordered]@{ node = 'AI Agent Recalcular'; type = 'ai_tool'; index = 0 } ) ) }
  'Separar Respuesta' = [ordered]@{
    main = @(
      ,@(
        ,[ordered]@{
          node = 'Enviar texto a WhatsApp'
          type = 'main'
          index = 0
        }
      )
    )
  }
  'Enviar texto a WhatsApp' = [ordered]@{
    main = @(
      ,@(
        ,[ordered]@{
          node = 'Detectar Cuenta Ecuador'
          type = 'main'
          index = 0
        }
      )
    )
  }
  'Detectar Cuenta Ecuador' = [ordered]@{
    main = @(
      ,@(
        ,[ordered]@{
          node = 'Esperar 1 min Aviso Ecuador'
          type = 'main'
          index = 0
        }
      )
    )
  }
  'Esperar 1 min Aviso Ecuador' = [ordered]@{
    main = @(
      ,@(
        ,[ordered]@{
          node = 'Enviar Aviso Motivo Ecuador'
          type = 'main'
          index = 0
        }
      )
    )
  }
  'Detectar Asesor' = [ordered]@{
    main = @(
      ,@(
        ,[ordered]@{
          node = 'Notificar Asesor'
          type = 'main'
          index = 0
        }
      )
    )
  }
  'Detectar Aprobación' = [ordered]@{
    main = @(
      ,@(
        ,[ordered]@{
          node = 'Ejecutar Publicacion'
          type = 'main'
          index = 0
        }
      )
    )
  }
}

# ===================== NINGUN PRECIO SIN CALCULAR (23/12) =====================
# A una clienta que cambio de "Ecuador" a "EEUU" la IA le repitio el precio que ya le habia dado, sin llamar a la calculadora, aunque el
# prompt se lo prohibe. Ahora se comprueba: si la respuesta trae un precio y en ESTE turno no se uso la calculadora, no sale; la IA lo
# hace otra vez. Si ni asi lo calcula (o falla), al cliente se le dice que un asesor le confirma el precio, y "Detectar Asesor" avisa.
$agente = $nodes | Where-Object { $_.name -eq 'AI Agent' }
$agente.parameters.options['returnIntermediateSteps'] = $true
$precioJs = @'
// ¿La respuesta trae un precio ("Tasa: 0.87 USD", "recibes 174 USD")? Una cuenta para pagar o la nota del estado no cuentan.
function traePrecio(out, conEstado){
  const t = String(out || '').split(/^\s*\*?\s*cuenta\s+autorizada\b/im)[0].replace(/\*/g, '');
  if (/\btasa(?:\s+[a-záéíóúñ]+){0,4}\s*(?::|\bes\b|\best[aá]\b)\s*(?:en|a|de)?\s*\$?\d/i.test(t)) return true;   // ("Tasa Especial Navideña sin $1 de comisión" no es un precio)
  if (conEstado) return false;
  const MONTO = '(?:\\$\\s*\\d[\\d.,]*|\\d[\\d.,]*\\s*(?:\\$|usdt?|eur|euros?|d[oó]lares|bs\\b|bol[ií]vares|ves|cop|pesos|pen|soles|clp|brl|reales|ars|mxn|dop|uyu|pyg|bob))';
  return new RegExp('\\b(?:recib(?:e|es|en|ir[ií]as?|ir[aá]s?|ir[aá]n)|llegan?|llegar[ií]an?|llegar[aá]n?|deb(?:e|es|er[ií]as?) (?:enviar|pasar|depositar|transferir))\\b[^\\n]{0,60}?' + MONTO, 'i').test(t);
}
// Cuando la IA no usa la calculadora, n8n no manda intermediateSteps (ni vacio): si falta, NO calculo (24/12: asi se escapo un precio inventado).
const calculo = j => { const p = (j || {}).intermediateSteps; return Array.isArray(p) && p.length > 0; };
'@
$nodes += [ordered]@{
  parameters = [ordered]@{ jsCode = $precioJs + @'

const j = $input.first().json || {};
let conEstado = false;
// (si ademas pregunto la tasa, la respuesta si trae un precio: se revisa entero)
try { const ro = $('Revisar Operacion').first().json; conEstado = !!ro.notaIA && (ro.preguntaCliente || {}).tipo !== 'tasa'; } catch(e){}
return [{ json: Object.assign({}, j, { recalcular: traePrecio(j.output, conEstado) && !calculo(j) }) }];
'@ }
  type = 'n8n-nodes-base.code'; typeVersion = 2; position = @(2180, 700); id = 'e7f8a9b0-0001-4c00-8c00-revisaprec01'; name = 'Revisar Precio'
}
$nodes += [ordered]@{
  parameters = [ordered]@{ conditions = [ordered]@{ boolean = @( ,[ordered]@{ value1 = '={{ $json.recalcular === true }}'; value2 = $true } ) } }
  type = 'n8n-nodes-base.if'; typeVersion = 1; position = @(2380, 700); id = 'e7f8a9b0-0002-4c00-8c00-preciosinc01'; name = '¿Precio sin Calcular?'
}
$nodes += [ordered]@{
  parameters = [ordered]@{
    promptType = $agente.parameters.promptType
    options = $agente.parameters.options
    text = $agente.parameters.text.Substring(0, $agente.parameters.text.LastIndexOf('}}')).TrimEnd() + ' + ''\n\n[AVISO DEL SISTEMA: tu respuesta anterior a este mensaje NO se envio, porque daba un precio sin usar la calculadora. Llama AHORA a calculadora_remesas con el origen, el destino y el monto que dice el cliente en este mensaje (lo que no diga aqui, de lo ultimo que hablaron) y responde con ese resultado. Si falta un dato, preguntalo sin dar numeros. No menciones este aviso.]'' }}'
  }
  type = $agente.type; typeVersion = $agente.typeVersion; position = @(2580, 640); id = 'e7f8a9b0-0003-4c00-8c00-recalcular01'; name = 'AI Agent Recalcular'
  executeOnce = $true; retryOnFail = $true; maxTries = 2; waitBetweenTries = 3000; onError = 'continueRegularOutput'; alwaysOutputData = $true
}
$nodes += [ordered]@{
  parameters = [ordered]@{ jsCode = $precioJs + @'

__CUENTA_VENTAS__
__FRASE_VOUCHER__
__MONEDAS_JK__
__SI_HAY__
// Lo que de verdad se le contesta al cliente.
const j = $input.first().json || {};
const { intermediateSteps, recalcular, ...resto } = j;
let ro = {};
try { ro = $('Revisar Operacion').first().json || {}; } catch(e){ ro = {}; }
const out = String(j.output || '').trim();
let res = resto;                                                         // la primera respuesta estaba bien
if (recalcular !== false && !(out && !(traePrecio(out, false) && !calculo(j)))) res = { output: 'Un asesor te confirma el precio enseguida 🙏' };   // la segunda tampoco calculo
let texto = String(res.output || '');
// "Listo, recibido! Procesamos tu remesa" solo sale si el pedido esta completo (28/12, ver "Revisar Operacion").
const CONFIRMA = /\blisto[\s,.!]*(?:ya\s+)?(?:lo\s+)?recibid[oa]s?\b|\b(?:ya\s+)?(?:procesamos|procesaremos|estamos procesando)\s+(?:tu|su)\s+(?:remesa|env[ií]o|pedido|giro|transferencia)/i;
// ("cuando deposites procesamos tu envio" no confirma nada). Si traia ademas un precio o la cuenta para pagar, eso se queda.
const lineas = texto.split('\n');
// ("No se tarda mucho, procesamos tu remesa enseguida" contesta cuanto tarda, no confirma un pedido: tambien se queda.)
const MARCA_ESPERA = '__MARCA_ESPERA__';
const confirma = l => CONFIRMA.test(l) && !/\b(cuando|apenas|una vez|luego|despu[eé]s|para que)\b/i.test(l) && (/\brecibid[oa]/i.test(l) || !/\b(tard|demor)/i.test(l));
// (31/12) Hoy no hay esa moneda: el aviso va tal cual, aunque la IA lo cambie.
if (ro.fraseEspera){ if (texto.indexOf(MARCA_ESPERA) === -1 || lineas.some(confirma)) texto = ro.fraseEspera; }
else if (ro.siDiceRecibido && lineas.some(confirma)){
  const quedan = lineas.filter(l => !confirma(l)).join('\n').trim();
  texto = /cuenta\s+autorizada/i.test(quedan) ? ro.siDiceRecibido + '\n' + quedan : traePrecio(quedan, false) ? quedan + '\n' + ro.siDiceRecibido : ro.siDiceRecibido;
}
// Pregunto algo junto con el deposito: la confirmacion no puede faltar.
// (Ni la frase del voucher: si la IA la cambio o la olvido, va tal cual, 29/12.)
else if (ro.pideFrase && ro.fraseNota && texto.indexOf(FRASE_JK) === -1) texto = (ro.preguntaCliente && texto ? texto + '\n' : '') + ro.fraseNota;
else if (ro.preguntaCliente && ro.fraseNota && texto.indexOf(ro.fraseNota.slice(0, 12)) === -1) texto = (texto ? texto + '\n' : '') + ro.fraseNota;
// Dia cerrado (29/12): a Carolina no se le pasa cuenta, salvo la que Kelvin puso hoy (cuenta_ventas_mayor.js). A los demas, igual que siempre.
try {
  const llaveC = ((($('Cuando lo Llama el Bot').first().json.body || {}).data) || {}).key || {};
  if (ro.noLabora && esCarolinaJK(llaveC.remoteJid, llaveC.remoteJidAlt)){
    let monC = null;
    try { monC = $('Redis Leer Monedas').first().json.monedas; } catch(e){}
    texto = sinCuentasCerradoJK(texto, monC, $('Code in JavaScript').first().json.cuentas, ro.cuandoAbre, t => traePrecio(t, false));
  }
} catch(e){}
// (31/12) La IA dijo "no hay" de una moneda que hoy SI hay (repitio lo que habia dicho mas temprano): se corrige (si_hay_jk.js).
if (!ro.fraseEspera) try { texto = corrigeNoHayJK(texto, $('Cuando lo Llama el Bot').first().json.mensajeCombinado, $('Code in JavaScript').first().json.siHayHoy); } catch(e){}
if (ro.avisoFrase) res = Object.assign({}, res, { avisoFrase: ro.avisoFrase });      // "Separar Respuesta" lo manda en un mensaje aparte
return [{ json: texto === String(res.output || '') ? res : Object.assign({}, res, { output: texto }) }];
'@ }
  type = 'n8n-nodes-base.code'; typeVersion = 2; position = @(2780, 700); id = 'e7f8a9b0-0004-4c00-8c00-respfinal001'; name = 'Respuesta Final'
}
if($agente.parameters.text -notmatch '\}\}\s*$'){ throw 'El texto de AI Agent no termina en }}: no puedo armar AI Agent Recalcular.' }

# ===================== HORARIO (habitual y eventual, de horario_jk.js) =====================
. (Join-Path $PSScriptRoot 'horario_jk.ps1')
foreach($n in $nodes){
  if($n.name -eq 'Revisar Operacion'){
    if(-not $n.parameters.jsCode.Contains('__HORARIO_JK__')){ throw 'Falta __HORARIO_JK__ en Revisar Operacion' }
    $n.parameters.jsCode = $n.parameters.jsCode.Replace('__HORARIO_JK__', $horarioJs)
  }
}

# ===================== LA FRASE OBLIGATORIA EN EL VOUCHER (frase_voucher_jk.js, 29/12) =====================
$fraseJs = [System.IO.File]::ReadAllText((Join-Path $PSScriptRoot 'frase_voucher_jk.js'), [System.Text.Encoding]::UTF8).TrimStart([char]0xFEFF).TrimEnd()
foreach($nom in @('Revisar Operacion', 'Respuesta Final', 'Detectar Cuenta Ecuador')){
  $nd = $nodes | Where-Object { $_.name -eq $nom }
  if(-not $nd.parameters.jsCode.Contains('__FRASE_VOUCHER__')){ throw "Falta __FRASE_VOUCHER__ en $nom" }
  $nd.parameters.jsCode = $nd.parameters.jsCode.Replace('__FRASE_VOUCHER__', $fraseJs)
}

# ===================== QUE MONEDA HAY HOY (disponibilidad_jk.js, 23/12) =====================
$dispJs = [System.IO.File]::ReadAllText((Join-Path $PSScriptRoot 'disponibilidad_jk.js'), [System.Text.Encoding]::UTF8).TrimStart([char]0xFEFF).TrimEnd()
foreach($n in $nodes){
  if($n.name -eq 'Code in JavaScript'){
    if(-not $n.parameters.jsCode.Contains('__DISPONIBILIDAD__')){ throw 'Falta __DISPONIBILIDAD__ en Code in JavaScript' }
    $n.parameters.jsCode = $n.parameters.jsCode.Replace('__DISPONIBILIDAD__', $dispJs)
  }
}

# ===================== INYECCION DEL MOTOR DE CALCULO =====================
# FUENTE UNICA: src/motor.js es el mismo archivo que usa la app (React).
$motorPath = Join-Path $PSScriptRoot 'src\motor.js'
if(-not (Test-Path $motorPath)){ throw "No encontre el motor en $motorPath. El sub-workflow NO se puede construir sin el." }
$motorJs = [System.IO.File]::ReadAllText($motorPath, [System.Text.Encoding]::UTF8)
if($motorJs.Length -gt 0 -and [int][char]$motorJs[0] -eq 0xFEFF){ $motorJs = $motorJs.Substring(1) }

$motorJs = $motorJs -replace '(?m)^export\s+function\s+', 'function '
if($motorJs -match '(?m)^\s*(export|import)\s'){ throw 'src/motor.js tiene import/export que no supe quitar. Revisalo antes de desplegar.' }

foreach($prohibido in @('import.meta', 'window.', 'document.', 'localStorage')){
  $sinComentarios = ($motorJs -split "\n" | Where-Object { $_ -notmatch '^\s*(//|\*|/\*)' }) -join "\n"
  if($sinComentarios.Contains($prohibido)){ throw "src/motor.js usa '$prohibido', que no existe en n8n. El bot no puede recibirlo." }
}

$funcionesMotor = ([regex]::Matches($motorJs, '(?m)^function\s+(\w+)')) | ForEach-Object { $_.Groups[1].Value }
Write-Host ("Motor leido de src/motor.js: " + $funcionesMotor.Count + " funciones -> " + ($funcionesMotor -join ', '))
foreach($obligatoria in @('calcularTasaEnvio','calcularTasaRecibo','isCajaDolar','esEcuador','obtenerTasasProcesadas','calcularConversion','calcularConversionInversa')){
  if($funcionesMotor -notcontains $obligatoria){ throw "A src/motor.js le falta la funcion '$obligatoria'. El bot la necesita." }
}

foreach($n in $nodes){
  if($n.name -eq 'Code in JavaScript' -or $n.name -eq 'Calculadora de Conversion'){
    $n.parameters.jsCode = $n.parameters.jsCode.Replace('__MOTOR_JK__', $motorJs)
    if($n.parameters.jsCode.Contains('__MOTOR_JK__')){ throw ('Quedo un __MOTOR_JK__ sin reemplazar en ' + $n.name) }
  }
}

# ===== LOS DIAS CERRADOS NO GASTAN TURNO (29/12, cierres_jk.js) =====
. (Join-Path $PSScriptRoot 'cierres_jk.ps1')
$nCierres = 0
foreach($n in $nodes){
  if($n.parameters -and $n.parameters.jsCode -and $n.parameters.jsCode.Contains('__CIERRES_JK__')){ $n.parameters.jsCode = $n.parameters.jsCode.Replace('__CIERRES_JK__', $cierresJs); $nCierres++ }
}
if($nCierres -ne 1){ throw "Los dias cerrados quedaron en $nCierres nodos (debe ser 1)." }

# ===== DETAL A GRUPOS DE PAIS (17/12): la pieza compartida (lector del mayor + reglas del detal), ver detal_paises.ps1 =====
. (Join-Path $PSScriptRoot 'detal_paises.ps1')
$destinoSinMotor = Get-DestinoDetalJs $PSScriptRoot $false
$destinoConMotor = Get-DestinoDetalJs $PSScriptRoot $true
foreach($n in $nodes){
  if($n.parameters -and $n.parameters.jsCode -and $n.parameters.jsCode.Contains('__DESTINO_DETAL__')){
    $js = $destinoSinMotor
    if($n.name -eq 'Armar Filas Noche'){ $js = $destinoConMotor }
    $n.parameters.jsCode = $n.parameters.jsCode.Replace('__DESTINO_DETAL__', $js)
  }
}
# ===== HOY NO HAY ESA MONEDA (31/12): espera_moneda_jk.js =====
$esperaJs = [System.IO.File]::ReadAllText((Join-Path $PSScriptRoot 'espera_moneda_jk.js'), [System.Text.Encoding]::UTF8).TrimStart([char]0xFEFF).TrimEnd()
$marcaEspera = [regex]::Match($esperaJs, "(?m)^const MARCA_ESPERA_JK = '([^']+)';").Groups[1].Value
if(-not $marcaEspera){ throw 'No encuentro MARCA_ESPERA_JK en espera_moneda_jk.js' }
$nEspera = 0
# El efectivo por ciudad (efectivo_ciudad_jk.js, 31/12): de que estado es cada ciudad lo sabe el mayor
$mayorTxt = [System.IO.File]::ReadAllText((Join-Path $PSScriptRoot 'build_mayor.ps1'), [System.Text.Encoding]::UTF8).Replace("`r`n", "`n")
$mEstados = [regex]::Match($mayorTxt, '(?ms)^const ESTADO_DE_CIUDAD = \{.*?\};')
if(-not $mEstados.Success){ throw 'No encuentro ESTADO_DE_CIUDAD en build_mayor.ps1' }
$efectivoJs = [System.IO.File]::ReadAllText((Join-Path $PSScriptRoot 'efectivo_ciudad_jk.js'), [System.Text.Encoding]::UTF8).TrimStart([char]0xFEFF).TrimEnd().Replace('__ESTADO_DE_CIUDAD__', $mEstados.Value)
# Lo que SI hay hoy (si_hay_jk.js, 31/12). "Respuesta Final" lleva solo los nombres de las monedas de disponibilidad_jk.js
$siHayJs = [System.IO.File]::ReadAllText((Join-Path $PSScriptRoot 'si_hay_jk.js'), [System.Text.Encoding]::UTF8).TrimStart([char]0xFEFF).TrimEnd()
$mMonedas = [regex]::Match($dispJs.Replace("`r`n", "`n"), '(?s)const MONEDAS_JK = \[.*?\n\];\nconst nombreMonedaJK[^\n]*\nconst llanoMonedaJK[^\n]*')
$mEnJK = [regex]::Match($dispJs.Replace("`r`n", "`n"), '(?s)function monedasEnJK\(t\)\{.*?\n\}')
if(-not $mMonedas.Success -or -not $mEnJK.Success){ throw 'No encuentro MONEDAS_JK o monedasEnJK en disponibilidad_jk.js' }
$nSiHay = 0
foreach($n in $nodes){ if($n.parameters -and $n.parameters.jsCode -and $n.parameters.jsCode.Contains('__SI_HAY__')){ $n.parameters.jsCode = $n.parameters.jsCode.Replace('__SI_HAY__', $siHayJs).Replace('__MONEDAS_JK__', ($mMonedas.Value + "`n" + $mEnJK.Value)); $nSiHay++ } }
if($nSiHay -ne 2){ throw "Lo que si hay quedo en $nSiHay nodos (deben ser 2)." }
$nEfectivo = 0
foreach($n in $nodes){ if($n.parameters -and $n.parameters.jsCode -and $n.parameters.jsCode.Contains('__EFECTIVO_CIUDAD__')){ $n.parameters.jsCode = $n.parameters.jsCode.Replace('__EFECTIVO_CIUDAD__', $efectivoJs); $nEfectivo++ } }
if($nEfectivo -ne 3){ throw "El efectivo por ciudad quedo en $nEfectivo nodos (deben ser 3)." }
foreach($n in $nodes){
  if($n.parameters -and $n.parameters.jsCode -and $n.parameters.jsCode.Contains('__ESPERA_MONEDA__')){ $n.parameters.jsCode = $n.parameters.jsCode.Replace('__ESPERA_MONEDA__', $esperaJs); $nEspera++ }
  if($n.name -eq 'Respuesta Final'){ $n.parameters.jsCode = $n.parameters.jsCode.Replace('__MARCA_ESPERA__', $marcaEspera) }
}
if($nEspera -ne 3){ throw "La espera de moneda quedo en $nEspera nodos (deben ser 3)." }
foreach($nom in @('Revisar Operacion', 'Armar Filas Noche')){
  $nd = $nodes | Where-Object { $_.name -eq $nom }
  if(-not $nd -or -not $nd.parameters.jsCode.Contains('const DESTINO_DETAL = (function(){')){ throw ('No quedo DESTINO_DETAL en ' + $nom) }
}

# ===================== LO QUE EL CLIENTE BORRO NO CUENTA (30/12, Kelvin) =====================
# Redis Leer Pregunta -> Ids por Revisar -> Redis Leer Borrados (uno por mensaje) -> Consultar Operaciones WhatsApp (una sola vez)
$nodes += [ordered]@{
  parameters = [ordered]@{ jsCode = @'
// Un renglon por cada mensaje con el que se va a trabajar (los de ahora y la cuenta guardada), para saber si el cliente lo borro.
let msgs = [], op = {};
try { msgs = $('Cuando lo Llama el Bot').first().json.mensajes || []; } catch(e){}
try { const raw = $('Redis Leer Operacion').first().json.operacion; op = (typeof raw === 'string' ? JSON.parse(raw) : raw) || {}; } catch(e){ op = {}; }
const de = x => (x && Array.isArray(x.mensajes)) ? x.mensajes : [];
const ids = (Array.isArray(msgs) ? msgs : []).concat(de(op.cuenta), de(op.pregCorrige)).map(m => String((m && m.id) || '')).filter((x, i, a) => x && a.indexOf(x) === i);
return (ids.length ? ids : ['nada']).map(idRevisar => ({ json: { idRevisar }, pairedItem: { item: 0 } }));
'@ }
  type = 'n8n-nodes-base.code'; typeVersion = 2; position = @(1456, 240); id = 'b0300000-0003-4a00-9a00-borrado00003'; name = 'Ids por Revisar'
}
$nodes += [ordered]@{
  parameters = [ordered]@{ operation = 'get'; key = '={{ ''borrado:'' + $json.idRevisar }}'; keyType = 'string'; propertyName = 'borrado'; options = @{} }
  type = 'n8n-nodes-base.redis'; typeVersion = 1; position = @(1680, 240); id = 'b0300000-0004-4a00-9a00-borrado00004'; name = 'Redis Leer Borrados'
  onError = 'continueRegularOutput'; alwaysOutputData = $true; credentials = [ordered]@{ redis = [ordered]@{ id = 'SKkvpS5A65SOcmJs'; name = 'Redis memoria para Cambios JK' } }
}
if($connections['Redis Leer Pregunta'].main[0][0].node -ne 'Consultar Operaciones WhatsApp'){ throw 'Redis Leer Pregunta ya no va a Consultar Operaciones: revisar' }
$connections['Redis Leer Pregunta'] = [ordered]@{ main = @( ,@( [ordered]@{ node = 'Ids por Revisar'; type = 'main'; index = 0 } ) ) }
$connections['Ids por Revisar'] = [ordered]@{ main = @( ,@( [ordered]@{ node = 'Redis Leer Borrados'; type = 'main'; index = 0 } ) ) }
$connections['Redis Leer Borrados'] = [ordered]@{ main = @( ,@( [ordered]@{ node = 'Consultar Operaciones WhatsApp'; type = 'main'; index = 0 } ) ) }
($nodes | Where-Object { $_.name -eq 'Consultar Operaciones WhatsApp' })['executeOnce'] = $true

# ===================== LA CUENTA QUE CAROLINA VERIFICA PASA A VENTAS MAYOR (28/12, cuenta_ventas_mayor.js) =====================
# Se anota en Redis (cuentaVentas:<id del mensaje>, 48 h) la cuenta que se le acaba de mandar a Carolina. Su emoji lo atiende "Grupos de
# Operadoras". Van ANTES del aviso de Ecuador (mas arriba en el canvas): ese espera 1 minuto y ella puede reaccionar enseguida.
$cuentaVentasJs = [System.IO.File]::ReadAllText((Join-Path $PSScriptRoot 'cuenta_ventas_mayor.js'), [System.Text.Encoding]::UTF8).TrimStart([char]0xFEFF).TrimEnd()
$respFinal = $nodes | Where-Object { $_.name -eq 'Respuesta Final' }
if(-not $respFinal.parameters.jsCode.Contains('__CUENTA_VENTAS__')){ throw 'Falta __CUENTA_VENTAS__ en Respuesta Final' }
$respFinal.parameters.jsCode = $respFinal.parameters.jsCode.Replace('__CUENTA_VENTAS__', $cuentaVentasJs)
$nodes += [ordered]@{
  parameters = [ordered]@{ jsCode = $cuentaVentasJs + @'

const llaveCV = ((($('Cuando lo Llama el Bot').first().json.body || {}).data) || {}).key || {};
if (!esCarolinaJK(llaveCV.remoteJid, llaveCV.remoteJidAlt)) return [];
const cj = $('Code in JavaScript').first().json || {};
const deHoy = new Set((Array.isArray(cj.cuentas) ? cj.cuentas : []).map(c => cualCuentaJK(c && c.Datos)).filter(Boolean));
const textos = $('Separar Respuesta').all();
const salen = [];
let usada = null;   // (29/12) la que se uso hoy, para cuando mañana digan "usemos la de ayer" (turno_cuentas_jk.js)
const llanoCV = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
$input.all().forEach((it, i) => {
  const r = (it.json || {}).data || it.json || {};
  const id = String((r.key || {}).id || ''), texto = String(((textos[i] || {}).json || {}).output || '').trim();
  if (!id || !/^\*?\s*cuenta\s+autorizada\b/i.test(texto)) return;
  const num = cualCuentaJK(texto);
  // vale = la cuenta del MAYOR que toca hoy. La del detal, o una vieja que la IA repitio de memoria, se anota para poder decirselo.
  const estado = !deHoy.has(num) ? 'otra' : cj.modo === 'mayor' ? 'vale' : 'detal';
  salen.push({ json: { clave: 'cuentaVentas:' + id, valor: JSON.stringify({ texto, estado, dia: hoyEcJK(), num }) } });
  const c = estado === 'vale' && cj.cuentas.find(x => x && x.Metodo && llanoCV(x.Pais) === 'ecuador' && cualCuentaJK(x.Datos) === num);
  const n = c && String(c.Datos).match(/\d[\d\s-]{4,}\d/);
  if (n) usada = { json: { clave: 'cuentaUsadaMayor:' + hoyEcJK(), valor: llanoCV(c.Metodo) + '|' + n[0].replace(/\D/g, ''), ttl: 2592000 } };   // igual que idCuentaJK; 30 dias, por si despues hay varios cerrados
});
if (usada) salen.push(usada);
return salen;
'@ }
  type = 'n8n-nodes-base.code'; typeVersion = 2; position = @(2560, -40); id = 'cv280000-0001-4a00-9c00-ctaventas001'; name = 'Cuenta para Verificar'; onError = 'continueRegularOutput'
}
$nodes += [ordered]@{
  parameters = [ordered]@{ operation = 'set'; key = '={{ $json.clave }}'; value = '={{ $json.valor }}'; keyType = 'string'; expire = $true; ttl = '={{ $json.ttl || 172800 }}' }
  type = 'n8n-nodes-base.redis'; typeVersion = 1; position = @(2800, -40); id = 'cv280000-0002-4a00-9c00-ctaventas002'; name = 'Redis Guardar Cuenta Verificar'
  onError = 'continueRegularOutput'; credentials = [ordered]@{ redis = [ordered]@{ id = 'SKkvpS5A65SOcmJs'; name = 'Redis memoria para Cambios JK' } }
}
$connections['Enviar texto a WhatsApp'].main = @( ,@( [ordered]@{ node = 'Cuenta para Verificar'; type = 'main'; index = 0 }, [ordered]@{ node = 'Detectar Cuenta Ecuador'; type = 'main'; index = 0 } ) )
$connections['Cuenta para Verificar'] = [ordered]@{ main = @( ,@( [ordered]@{ node = 'Redis Guardar Cuenta Verificar'; type = 'main'; index = 0 } ) ) }

$wf = [ordered]@{
  name = 'Bot JK - Atencion al Cliente e IA'
  nodes = $nodes
  connections = $connections
  settings = [ordered]@{ executionOrder = 'v1'; timezone = 'America/Bogota' }
}
$salida = Join-Path $PSScriptRoot 'workflow_ia_atencion.json'
$json = $wf | ConvertTo-Json -Depth 40
[System.IO.File]::WriteAllText($salida, $json, (New-Object System.Text.UTF8Encoding($false)))
Write-Host ('JSON generado: ' + $salida + ' | nodos: ' + $nodes.Count)
