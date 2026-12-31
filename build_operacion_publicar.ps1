# ============================================================================
#  WORKFLOW "Bot JK - Publicar y Registrar Operacion"  (Cambios JK - Fase 2)
# ============================================================================
#  Sub-workflow independiente para publicar aprobaciones, correcciones y
#  registrar operaciones (de dia y de noche) en Supabase.
#
#  Genera workflow_operacion_publicar.json.
#  Se sube con scripts\desplegar_operacion_publicar.ps1.
#  IMPORTANTE: guardar SIEMPRE con BOM UTF-8 (PowerShell 5.1 lo necesita).
# ============================================================================
$ErrorActionPreference = 'Stop'

$nodes = @(
  [ordered]@{
    parameters = [ordered]@{
      content = @'
## Bot JK - Publicar y Registrar Operacion

Ejecuta las publicaciones en el grupo de TRANSFERIR y registros en Supabase cuando lo llama el bot principal:
- **aprobar**: manda sticker Pedido Aprobado, re-descarga y publica la captura, separa y envía las cuentas, revisa montos y guarda cada cuenta en Supabase.
- **correccion**: publica los datos corregidos en TRANSFERIR y actualiza la fila en Supabase.
- **noche**: desempaca y guarda las filas nocturnas (`en_espera`) en Supabase.

Se mantiene inactivo hasta que Kelvin lo publique manualmente en n8n.
'@
      height = 320
      width = 520
      color = 4
    }
    id = 'pub22000-0000-4a00-9a00-pubnota00001'
    name = 'Nota'
    type = 'n8n-nodes-base.stickyNote'
    typeVersion = 1
    position = @(
      1900,
      -100
    )
  },
  [ordered]@{
    parameters = [ordered]@{
      inputSource = 'passthrough'
    }
    id = 'pub22000-0001-4a00-9a00-pubtrig00001'
    name = 'Cuando lo Llama el Bot'
    type = 'n8n-nodes-base.executeWorkflowTrigger'
    typeVersion = 1.1
    position = @(
      1900,
      300
    )
  },
  [ordered]@{
    parameters = [ordered]@{
      options = @{}
      rules = [ordered]@{
        values = @(
          [ordered]@{
            conditions = [ordered]@{
              options = [ordered]@{
                typeValidation = 'loose'
                leftValue = ''
                caseSensitive = $true
              }
              conditions = @(
                ,[ordered]@{
                  id = 'pub-aprobar'
                  leftValue = '={{ $json.modoPublicar }}'
                  rightValue = 'aprobar'
                  operator = [ordered]@{
                    operation = 'equals'
                    type = 'string'
                  }
                }
              )
              combinator = 'and'
            }
            renameOutput = $true
            outputKey = 'aprobar'
          },
          [ordered]@{
            conditions = [ordered]@{
              options = [ordered]@{
                typeValidation = 'loose'
                leftValue = ''
                caseSensitive = $true
              }
              conditions = @(
                ,[ordered]@{
                  id = 'pub-correccion'
                  leftValue = '={{ $json.modoPublicar }}'
                  rightValue = 'correccion'
                  operator = [ordered]@{
                    operation = 'equals'
                    type = 'string'
                  }
                }
              )
              combinator = 'and'
            }
            renameOutput = $true
            outputKey = 'correccion'
          },
          [ordered]@{
            conditions = [ordered]@{
              options = [ordered]@{
                typeValidation = 'loose'
                leftValue = ''
                caseSensitive = $true
              }
              conditions = @(
                ,[ordered]@{
                  id = 'pub-noche'
                  leftValue = '={{ $json.modoPublicar }}'
                  rightValue = 'noche'
                  operator = [ordered]@{
                    operation = 'equals'
                    type = 'string'
                  }
                }
              )
              combinator = 'and'
            }
            renameOutput = $true
            outputKey = 'noche'
          },
          [ordered]@{
            conditions = [ordered]@{
              options = [ordered]@{
                typeValidation = 'loose'
                leftValue = ''
                caseSensitive = $true
              }
              conditions = @(
                ,[ordered]@{
                  id = 'pub-efectivo'
                  leftValue = '={{ $json.modoPublicar }}'
                  rightValue = 'confirmar_efectivo'
                  operator = [ordered]@{
                    operation = 'equals'
                    type = 'string'
                  }
                }
              )
              combinator = 'and'
            }
            renameOutput = $true
            outputKey = 'confirmar_efectivo'
          }
        )
      }
    }
    id = 'pub22000-0002-4a00-9a00-pubswitch001'
    name = 'Router Publicacion'
    type = 'n8n-nodes-base.switch'
    typeVersion = 3.2
    position = @(
      2120,
      300
    )
  },
  [ordered]@{
    parameters = [ordered]@{
      jsCode = @'
// Desempaca las filas nocturnas enviadas por "Armar Filas Noche" para guardarlas 1 a 1 en Supabase.
const filas = Array.isArray($json.filas) ? $json.filas : [];
return filas.map(row => ({ json: row }));
'@
    }
    id = 'pub22000-0003-4a00-9a00-pubnoche0001'
    name = 'Desempacar Filas Noche'
    type = 'n8n-nodes-base.code'
    typeVersion = 2
    position = @(
      2360,
      740
    )
  },
  [ordered]@{
    parameters = [ordered]@{
      jsCode = @'
// Avisa en el grupo si los montos de las cuentas no suman lo que dice el comprobante.
// Solo avisa cuando esta SEGURO: si no se pudo leer el monto del comprobante, o si alguna
// cuenta no traia monto, se queda callado. Una falsa alarma cada dos por tres haria que
// nadie le haga caso.
let cuentas = [];
try { cuentas = $('Separar Cuentas').all().map(i => i.json); } catch(e){}
if (cuentas.length < 2) return [];                       // con una sola cuenta no hay nada que sumar

// Con varios depositos se compara con la SUMA de todos (28/12); si alguno no se leyo o son de monedas distintas, se calla.
let total = null, capturas = [];
try { total = $('Cuando lo Llama el Bot').first().json.montoComprobante; } catch(e){}
try { capturas = ($('Cuando lo Llama el Bot').first().json.registro || {}).capturas || []; } catch(e){}
if (capturas.length > 1){
  if (capturas.some(c => typeof c.monto !== 'number' || isNaN(c.monto)) || new Set(capturas.map(c => c.moneda).filter(Boolean)).size > 1) return [];
  total = capturas.reduce((a, c) => a + c.monto, 0);
}
if (total === null || total === undefined) return [];    // no se leyo el monto del comprobante

if (cuentas.some(c => c.monto === null || c.monto === undefined)) return [];  // falta algun monto

const suma = cuentas.reduce((a, c) => a + Number(c.monto), 0);
const dif = Math.round((Number(total) - suma) * 100) / 100;
if (Math.abs(dif) < 0.01) return [];                     // cuadra

// Si hay cuentas VIP, el monto publicado ya descuenta la comision VIP ($1 por cada cuenta VIP).
let comisionVip = 0;
try {
  const cv = $('Cuando lo Llama el Bot').first().json.comisionVip;
  if (typeof cv === 'number' && cv >= 0) comisionVip = cv;
} catch(e){}
const nVip = cuentas.filter(c => c.vip).length;
if (nVip > 0 && Math.abs((Number(total) - nVip * comisionVip) - suma) < 0.01) return [];

const redondo = (n) => (Math.round(n * 100) / 100);
return [{ json: { aviso:
  'OJO: el comprobante dice $' + redondo(total) + ' y las ' + cuentas.length +
  ' cuentas suman $' + redondo(suma) + '. Diferencia: $' + redondo(Math.abs(dif)) } }];
'@
    }
    type = 'n8n-nodes-base.code'
    typeVersion = 2
    position = @(
      3460,
      400
    )
    id = 'd0e1f2a3-0000-4b00-9000-revisarmont01'
    name = 'Revisar Montos'
    executeOnce = $true
  },
  [ordered]@{
    parameters = [ordered]@{
      specifyBody = 'json'
      url = 'http://evolution-api:8080/message/sendText/BOT%20JK%20Kelvin'
      options = @{}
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
      jsonBody = '={{ JSON.stringify({ number: "593961230380-1601657528@g.us", text: $json.aviso }) }}'
      genericAuthType = 'httpHeaderAuth'
      authentication = 'genericCredentialType'
    }
    id = 'd0e1f2a3-0000-4b00-9000-avisarmonto01'
    name = 'Avisar Montos'
    type = 'n8n-nodes-base.httpRequest'
    typeVersion = 4
    position = @(
      3640,
      400
    )
    onError = 'continueRegularOutput'
    retryOnFail = $true
    maxTries = 2
    waitBetweenTries = 1000
    alwaysOutputData = $true
    credentials = [ordered]@{
      httpHeaderAuth = [ordered]@{
        id = '70cMtifwmTdIqY1l'
        name = 'Evolution apikey Kelvin 0380'
      }
    }
  },
  [ordered]@{
    parameters = [ordered]@{
      url = 'http://evolution-api:8080/message/sendText/BOT%20JK%20Kelvin'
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
      jsonBody = '={{ JSON.stringify({ number: "593961230380-1601657528@g.us", text: $json.texto }) }}'
      genericAuthType = 'httpHeaderAuth'
      authentication = 'genericCredentialType'
    }
    id = 'c9d0e1f2-0002-4a00-9c00-correccion02'
    name = 'Publicar Correccion'
    type = 'n8n-nodes-base.httpRequest'
    typeVersion = 4
    position = @(
      2336,
      736
    )
    onError = 'continueRegularOutput'
    retryOnFail = $true
    maxTries = 2
    waitBetweenTries = 1000
    alwaysOutputData = $true
    credentials = [ordered]@{
      httpHeaderAuth = [ordered]@{
        id = '70cMtifwmTdIqY1l'
        name = 'Evolution apikey Kelvin 0380'
      }
    }
  },
  [ordered]@{
    parameters = [ordered]@{
      value = '={{ JSON.stringify({ jid: $("Cuando lo Llama el Bot").first().json.jid, nombre: $("Cuando lo Llama el Bot").first().json.nombre, idCuenta: $("Cuando lo Llama el Bot").first().json.idCuenta, idCaptura: $("Cuando lo Llama el Bot").first().json.idCaptura, publicacion: $("Cuando lo Llama el Bot").first().json.publicacion }) }}'
      expire = $true
      ttl = 172800
      keyType = 'string'
      key = '={{ ''grupoMsg:'' + (($json.key && $json.key.id) || ($json.data && $json.data.key && $json.data.key.id) || ''nada'') }}'
      operation = 'set'
    }
    id = 'c9d0e1f2-0003-4a00-9c00-correccion03'
    name = 'Redis Guardar Publicacion Correccion'
    type = 'n8n-nodes-base.redis'
    typeVersion = 1
    position = @(
      2512,
      736
    )
    onError = 'continueRegularOutput'
    credentials = [ordered]@{
      redis = [ordered]@{
        id = 'SKkvpS5A65SOcmJs'
        name = 'Redis memoria para Cambios JK'
      }
    }
  },
  [ordered]@{
    parameters = [ordered]@{
      jsCode = @'
// La fila de esa cuenta en Supabase queda con los datos corregidos: asi, cuando la operadora devuelva la
// foto, la Fase B la compara con los datos BUENOS. Solo van las columnas que se cambian.
const v = $('Cuando lo Llama el Bot').first().json;
return [{ json: {
  cuentas: [{ id: v.idCuenta || '', texto: v.datos, monto: v.monto }],
  notas: v.fila ? 'Datos corregidos por el cliente (la cuenta anterior no va)' : 'Datos corregidos por el cliente (la operadora pidio: ' + (v.nota || 'verificar') + ')'
} }];
'@
    }
    type = 'n8n-nodes-base.code'
    typeVersion = 2
    position = @(
      2688,
      736
    )
    id = 'c9d0e1f2-0004-4a00-9c00-correccion04'
    name = 'Datos Correccion Supabase'
  },
  [ordered]@{
    parameters = [ordered]@{
      inputsToIgnore = ''
      tableId = 'transacciones_detal_por_whatsapp'
      filterString = '={{ ($("Cuando lo Llama el Bot").first().json.fila ? "id=eq." + $("Cuando lo Llama el Bot").first().json.fila : "id_msgs_grupo=cs." + JSON.stringify([ $("Cuando lo Llama el Bot").first().json.publicacion || "sin-dato" ])) + "&estado=in.(en_proceso,en_espera)" }}'
      resource = 'row'
      filterType = 'string'
      operation = 'update'
      dataToSend = 'autoMapInputData'
    }
    id = 'c9d0e1f2-0005-4a00-9c00-correccion05'
    name = 'Corregir Cuenta en Supabase'
    type = 'n8n-nodes-base.supabase'
    typeVersion = 1
    position = @(
      2864,
      736
    )
    onError = 'continueRegularOutput'
    credentials = [ordered]@{
      supabaseApi = [ordered]@{
        id = 'JCvvp9JkZ15OpA9E'
        name = 'Supabase Cambios JK'
      }
    }
  },
  [ordered]@{
    parameters = [ordered]@{
      operation = 'get'
      key = '={{ ''lastimg:'' + $(''Cuando lo Llama el Bot'').first().json.jid }}'
      keyType = 'string'
      propertyName = 'imgKeyId'
      options = @{}
    }
    type = 'n8n-nodes-base.redis'
    typeVersion = 1
    position = @(
      2380,
      220
    )
    id = 'bb22cc33-dd44-4271-9bbb-redisimg0001'
    name = 'Redis Leer ID Imagen'
    credentials = [ordered]@{
      redis = [ordered]@{
        id = 'SKkvpS5A65SOcmJs'
        name = 'Redis memoria para Cambios JK'
      }
    }
  },
  [ordered]@{
    parameters = [ordered]@{
      url = 'http://evolution-api:8080/chat/getBase64FromMediaMessage/BOT%20JK%20Kelvin'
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
      jsonBody = '={ "message": { "key": { "id": "{{ $json.idFoto }}" } }, "convertToMp4": false }'
      genericAuthType = 'httpHeaderAuth'
      authentication = 'genericCredentialType'
    }
    id = 'cc33dd44-ee55-4282-9ccc-redownload001'
    name = 'Re-descargar Imagen'
    type = 'n8n-nodes-base.httpRequest'
    typeVersion = 4
    position = @(
      2560,
      220
    )
    onError = 'continueRegularOutput'
    retryOnFail = $true
    maxTries = 2
    waitBetweenTries = 1000
    alwaysOutputData = $true
    credentials = [ordered]@{
      httpHeaderAuth = [ordered]@{
        id = '70cMtifwmTdIqY1l'
        name = 'Evolution apikey Kelvin 0380'
      }
    }
  },
  [ordered]@{
    parameters = [ordered]@{
      # Si una foto no se pudo bajar va un texto avisando, para que no falte un deposito sin que nadie lo note. De a una: salen en orden.
      url = '={{ $json.base64 ? "http://evolution-api:8080/message/sendMedia/BOT%20JK%20Kelvin" : "http://evolution-api:8080/message/sendText/BOT%20JK%20Kelvin" }}'
      options = @{ batching = @{ batch = @{ batchSize = 1; batchInterval = 1000 } } }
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
      jsonBody = '={{ JSON.stringify($json.base64 ? { number: "593961230380-1601657528@g.us", mediatype: "image", mimetype: ($json.mimetype || "image/jpeg"), media: $json.base64, caption: $("Separar Fotos").item.json.texto } : { number: "593961230380-1601657528@g.us", text: ($("Separar Fotos").item.json.texto + "\n(No se pudo bajar la foto de la captura: revisala en el chat del cliente)") }) }}'
      genericAuthType = 'httpHeaderAuth'
      authentication = 'genericCredentialType'
    }
    id = 'dd44ee55-ff66-4393-9ddd-sendimg0001'
    name = 'Enviar Imagen Grupo'
    type = 'n8n-nodes-base.httpRequest'
    typeVersion = 4
    position = @(
      2740,
      220
    )
    onError = 'continueRegularOutput'
    retryOnFail = $true
    maxTries = 2
    waitBetweenTries = 1000
    alwaysOutputData = $true
    credentials = [ordered]@{
      httpHeaderAuth = [ordered]@{
        id = '70cMtifwmTdIqY1l'
        name = 'Evolution apikey Kelvin 0380'
      }
    }
  },
  [ordered]@{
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
      jsonBody = '={ "number": "{{ $("Cuando lo Llama el Bot").first().json.jid }}", "sticker": "https://grupojk-cambios.github.io/grupojk-conversor/logos/sticker-pedido-aprobado.webp" }'
      genericAuthType = 'httpHeaderAuth'
      authentication = 'genericCredentialType'
    }
    id = 'ee55ff66-aa77-4404-9eee-sendsticker01'
    name = 'Enviar Sticker Cliente'
    type = 'n8n-nodes-base.httpRequest'
    typeVersion = 4
    position = @(
      2920,
      220
    )
    onError = 'continueRegularOutput'
    retryOnFail = $true
    maxTries = 2
    waitBetweenTries = 1000
    alwaysOutputData = $true
    credentials = [ordered]@{
      httpHeaderAuth = [ordered]@{
        id = '70cMtifwmTdIqY1l'
        name = 'Evolution apikey Kelvin 0380'
      }
    }
  },
  [ordered]@{
    parameters = [ordered]@{
      value = '={{ JSON.stringify({ jid: $(''Cuando lo Llama el Bot'').first().json.jid, nombre: $(''Cuando lo Llama el Bot'').first().json.nombreMostrar, idCuenta: $(''Cuando lo Llama el Bot'').first().json.idCuenta, idCaptura: $(''Cuando lo Llama el Bot'').first().json.idImagen }) }}'
      expire = $true
      ttl = 172800
      keyType = 'string'
      key = '={{ ''grupoMsg:'' + (($json.key && $json.key.id) || ($json.data && $json.data.key && $json.data.key.id) || ''nada'') }}'
      operation = 'set'
    }
    id = 'd0e1f2a3-0000-4b00-9000-marcapubimg1'
    name = 'Marcar Publicacion Imagen'
    type = 'n8n-nodes-base.redis'
    typeVersion = 1
    position = @(
      2740,
      60
    )
    onError = 'continueRegularOutput'
    credentials = [ordered]@{
      redis = [ordered]@{
        id = 'SKkvpS5A65SOcmJs'
        name = 'Redis memoria para Cambios JK'
      }
    }
  },
  [ordered]@{
    parameters = [ordered]@{
      value = '={{ JSON.stringify({ jid: $(''Cuando lo Llama el Bot'').first().json.jid, nombre: $(''Cuando lo Llama el Bot'').first().json.nombreMostrar, idCuenta: ($(''Separar Cuentas'').item.json.idCuenta || $(''Cuando lo Llama el Bot'').first().json.idCuenta), idCaptura: $(''Cuando lo Llama el Bot'').first().json.idImagen }) }}'
      expire = $true
      ttl = 172800
      keyType = 'string'
      key = '={{ ''grupoMsg:'' + (($json.key && $json.key.id) || ($json.data && $json.data.key && $json.data.key.id) || ''nada'') }}'
      operation = 'set'
    }
    id = 'd0e1f2a3-0000-4b00-9000-marcapubcta1'
    name = 'Marcar Publicacion Cuenta'
    type = 'n8n-nodes-base.redis'
    typeVersion = 1
    position = @(
      3280,
      400
    )
    onError = 'continueRegularOutput'
    credentials = [ordered]@{
      redis = [ordered]@{
        id = 'SKkvpS5A65SOcmJs'
        name = 'Redis memoria para Cambios JK'
      }
    }
  },
  [ordered]@{
    parameters = [ordered]@{
      jsCode = @'
// Una publicacion por cada cuenta que mando el cliente, con una cabecera que diga de quien
// es y por cuanto. Antes salia el bloque pelado y la operadora no sabia de quien era.
const ap = $('Cuando lo Llama el Bot').first().json || {};
const nombre = ap.nombreMostrar || ap.nombre || 'Cliente';

let lista = (ap.mensajesAprobar !== undefined) ? (ap.mensajesAprobar || []) : (ap.mensajes || []);
const ro = { registro: ap.registro || null };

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
const cuentasSep = bloquesDeCuentas(lista, nombre, ap.datosCuenta, ap.idCuenta, montoDelDeposito(ro, ap.montoComprobante), {
  modoTarifa: ap.modoTarifa || 'detal',
  comisionVip: ap.comisionVip,
  esVipGlobal: Boolean(ap.esVipGlobal),
  monedaDeposito: ap.monedaDeposito || ''
});

// ===== DETAL A GRUPOS DE PAIS (17/12, Kelvin) =====
// "el capture o pago va al mismo grupo transferir depo y el pedido o datos si van a grupo pais correspondiente".
// Cada cuenta de Colombia, Peru, Chile, Argentina, Brasil, Mexico, Panama, Paraguay o Cuba va al grupo de su pais (lo busca en
// grupos_mayor, nodo "Leer Grupos de Pais") con el monto en moneda local (tasa del detal, la misma de la calculadora; si el
// cliente ya lo escribio, el suyo). Venezuela, Banesco, Ecuador, las cajas, o si algo no se pudo: a transferir, como siempre.
// Si el pais no era seguro, "Revisar Operacion" ya le pregunto al cliente y aqui llega lo que contesto (paisConfirmado).
// Las reglas estan en detal_paises.js; el pais lo lee el MISMO lector del mayor.
__DESTINO_DETAL__
let repartidas = cuentasSep;
try {
  let grupos = [];
  try { grupos = $('Leer Grupos de Pais').all().map(i => i.json); } catch(e){ grupos = []; }
  repartidas = DESTINO_DETAL.repartirPorPais(cuentasSep, {
    nombre, grupos, confirmado: ap.paisConfirmado || '', paises: Array.isArray(ap.paises) ? ap.paises : [],
    mensajes: (lista || []).map(m => ({ id: (m && m.id) || '', texto: limpiarNotasBot(m && m.texto) })),
    origen: DESTINO_DETAL.origenDelDeposito((ap.registro || {}).capturas, ap.monedaDeposito),
    deposito: montoDelDeposito(ro, ap.montoComprobante), comisionVip: ap.comisionVip
  });
} catch(e){
  // (si algo falla aqui, todas van a transferir como antes)
  repartidas = cuentasSep.map(c => Object.assign({}, c, { grupo: '', notaPais: 'error: ' + String(e && e.message || e) }));
}
// (pairedItem 0: ahora entran las filas de grupos_mayor, y todas las cuentas vienen de la misma publicacion)
return repartidas.map(b => ({ json: b, pairedItem: { item: 0 } }));
'@
    }
    type = 'n8n-nodes-base.code'
    typeVersion = 2
    position = @(
      2920,
      400
    )
    id = 'ff66aa77-bb88-4505-9fff-separarctas1'
    name = 'Separar Cuentas'
  },
  [ordered]@{
    parameters = [ordered]@{
      url = 'http://evolution-api:8080/message/sendText/BOT%20JK%20Kelvin'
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
      jsonBody = '={{ JSON.stringify({ number: "593961230380-1601657528@g.us", text: $json.cuenta }) }}'
      genericAuthType = 'httpHeaderAuth'
      authentication = 'genericCredentialType'
    }
    id = 'aa77bb88-cc99-4616-9aaa-sendcuenta01'
    name = 'Enviar Cuenta Grupo'
    type = 'n8n-nodes-base.httpRequest'
    typeVersion = 4
    position = @(
      3100,
      400
    )
    onError = 'continueRegularOutput'
    retryOnFail = $true
    maxTries = 2
    waitBetweenTries = 1000
    alwaysOutputData = $true
    credentials = [ordered]@{
      httpHeaderAuth = [ordered]@{
        id = '70cMtifwmTdIqY1l'
        name = 'Evolution apikey Kelvin 0380'
      }
    }
  },
  [ordered]@{
    parameters = [ordered]@{
      jsCode = @'
// Arma UNA fila de reporte por cada operacion aprobada (comprobante + cuenta destino).
// Orden de columnas (debe coincidir con la tabla de Excel): Fecha, Cliente, Numero, CuentaDestino, Comprobante, Tipo.
function p2(n){ return String(n).padStart(2,'0'); }
const d = new Date(Date.now() - 5*3600000); // hora Ecuador (UTC-5)
const fecha = d.getUTCFullYear()+'-'+p2(d.getUTCMonth()+1)+'-'+p2(d.getUTCDate())+' '+p2(d.getUTCHours())+':'+p2(d.getUTCMinutes());
let a = {};
try { a = $('Cuando lo Llama el Bot').first().json || {}; } catch(e){}
const cliente = a.nombre || 'Cliente';
const numero = a.numero ? ('+'+a.numero) : '';
const cuenta = String(a.datosCuenta || '').replace(/\n+/g,' | ').trim();
let comprobante = '';
const mc = String(a.mensajeCombinado || '');
const m = mc.match(/datos leidos:\s*([^\]]*)\]/i);
if (m) comprobante = m[1].trim(); else comprobante = '(ver comprobante en grupo)';
let tipo = 'detal';
tipo = a.modoTarifa || 'detal';
const fila = [fecha, cliente, numero, cuenta, comprobante, tipo];
return [{ json: { Fecha:fecha, Cliente:cliente, Numero:numero, CuentaDestino:cuenta, Comprobante:comprobante, Tipo:tipo, fila } }];
'@
    }
    type = 'n8n-nodes-base.code'
    typeVersion = 2
    position = @(
      2380,
      340
    )
    id = 'bb88cc99-dd00-4727-9bbb-registrarop1'
    name = 'Registrar Operación'
    onError = 'continueRegularOutput'
    alwaysOutputData = $true
  },
  [ordered]@{
    parameters = [ordered]@{
      jsCode = @'
// ===== LAS FILAS PARA SUPABASE (tabla transacciones_detal_por_whatsapp), DE DIA =====
// UNA FILA POR CUENTA DESTINO: cada cuenta tiene su propio estado y pasa a 'enviada' cuando la
// operadora devuelve la foto de ESA cuenta (pedido de Kelvin, 20/11). Las cuentas de un mismo
// deposito comparten id_msg_captura. Corre DESPUES de publicar en el grupo, asi cada fila guarda el
// id de su publicacion (id_msgs_grupo): con eso "Marcar Enviada en Supabase" encuentra la fila.
// Los campos se llaman EXACTAMENTE como las columnas: el nodo siguiente los guarda tal cual.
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
const ap = $('Cuando lo Llama el Bot').first().json || {};
const reg = ap.registro || {};
const idDe = j => String((j && j.key && j.key.id) || (j && j.data && j.data.key && j.data.key.id) || '');
let separadas = [], enviadas = [], idFotos = [];
try { separadas = $('Separar Cuentas').all().map(i => i.json); } catch(e){}
try { enviadas = $('Enviar Cuenta Grupo').all().map(i => i.json); } catch(e){}
try { idFotos = $('Enviar Imagen Grupo').all().map(i => idDe(i.json)).filter(Boolean); } catch(e){}
const base = filaBase(reg, ap.numero || ap.jid, ap.nombreMostrar || ap.nombre, ap.idImagen);
const ahoraIso = new Date().toISOString();
return separadas.map((c, i) => ({ json: Object.assign({}, base, {
  estado: 'en_proceso',
  cuentas: [Object.assign({ id: c.idCuenta || '', texto: c.texto || c.cuenta || '', monto: (c.monto === undefined ? null : c.monto) },
                          c.grupoNombre ? { pais: c.pais || '', grupoPais: c.grupoNombre, grupo: c.grupo || '', textoPais: c.textoPais || '' } : (c.pais ? { pais: c.pais } : {}), c.esperaMoneda ? { esperaMoneda: c.esperaMoneda } : {})],
  // Las fotos de los depositos van con la primera cuenta: si la operadora responde a cualquiera de ellas, es esa.
  id_msgs_grupo: [idDe(enviadas[i])].concat(i === 0 ? idFotos : []).filter(Boolean),
  fuera_de_horario: false,
  publicado_en: ahoraIso,
  notas: separadas.length > 1 ? ('Cuenta ' + (i + 1) + ' de ' + separadas.length + ' del mismo deposito') : null
}) }));
'@
    }
    type = 'n8n-nodes-base.code'
    typeVersion = 2
    position = @(
      3728,
      208
    )
    id = 'a1b2c3d4-0009-4e00-9a00-registro00009'
    name = 'Armar Fila Supabase'
    onError = 'continueRegularOutput'
  },
  [ordered]@{
    parameters = [ordered]@{
      tableId = 'transacciones_detal_por_whatsapp'
      operation = 'create'
      resource = 'row'
      inputsToIgnore = ''
      dataToSend = 'autoMapInputData'
    }
    id = 'a1b2c3d4-0010-4e00-9a00-registro00010'
    name = 'Guardar Operacion en Supabase'
    type = 'n8n-nodes-base.supabase'
    typeVersion = 1
    position = @(
      3904,
      208
    )
    onError = 'continueRegularOutput'
    credentials = [ordered]@{
      supabaseApi = [ordered]@{
        id = 'JCvvp9JkZ15OpA9E'
        name = 'Supabase Cambios JK'
      }
    }
  },
  [ordered]@{
    parameters = [ordered]@{
      conditions = [ordered]@{
        options = [ordered]@{
          caseSensitive = $false
          leftValue = ''
          typeValidation = 'loose'
        }
        conditions = @(
          ,[ordered]@{
            id = 'pub-es-ef-1'
            leftValue = '={{ String($("Cuando lo Llama el Bot").first().json.efectivoPersona || "").trim() }}'
            rightValue = ''
            operator = [ordered]@{
              type = 'string'
              operation = 'notEmpty'
            }
          }
        )
        combinator = 'and'
      }
      options = @{}
    }
    id = 'pub22000-0040-4a00-9a00-pubefif00001'
    name = 'Es Efectivo Confirmado?'
    type = 'n8n-nodes-base.if'
    typeVersion = 2
    position = @(
      2360,
      120
    )
  },
  [ordered]@{
    parameters = [ordered]@{
      url = 'http://evolution-api:8080/message/sendText/BOT%20JK%20Kelvin'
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
      jsonBody = '={{ JSON.stringify({ number: "593961230380-1601657528@g.us", text: "💵 *EFECTIVO CONFIRMADO* con *" + ($("Cuando lo Llama el Bot").first().json.efectivoPersona || "Equipo") + "* ($" + ($("Cuando lo Llama el Bot").first().json.montoComprobante ?? "") + ") — Cliente: *" + ($("Cuando lo Llama el Bot").first().json.nombreMostrar || "Cliente") + "*" }) }}'
      genericAuthType = 'httpHeaderAuth'
      authentication = 'genericCredentialType'
    }
    id = 'pub22000-0041-4a00-9a00-pubefok00001'
    name = 'Enviar Aviso Efectivo Grupo'
    type = 'n8n-nodes-base.httpRequest'
    typeVersion = 4
    position = @(
      2580,
      40
    )
    onError = 'continueRegularOutput'
    retryOnFail = $true
    maxTries = 2
    waitBetweenTries = 1000
    alwaysOutputData = $true
    credentials = [ordered]@{
      httpHeaderAuth = [ordered]@{
        id = '70cMtifwmTdIqY1l'
        name = 'Evolution apikey Kelvin 0380'
      }
    }
  },
  [ordered]@{
    parameters = [ordered]@{
      url = 'http://evolution-api:8080/message/sendText/BOT%20JK%20Kelvin'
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
      jsonBody = '={{ JSON.stringify({ number: "593961230380-1601657528@g.us", text: "💵 *CONFIRMAR EFECTIVO EN LOCAL*\nCliente: *" + ($json.nombreMostrar || "Cliente") + "*\nMonto: *$" + ($json.montoComprobante ?? "") + "* con *" + ($json.efectivoPersona || "Equipo") + "*\n\nReacciona con 👍 / ✅ para aprobar, o ❌ si no se ha recibido." }) }}'
      genericAuthType = 'httpHeaderAuth'
      authentication = 'genericCredentialType'
    }
    id = 'pub22000-0042-4a00-9a00-pubefask0001'
    name = 'Enviar Confirmacion Efectivo'
    type = 'n8n-nodes-base.httpRequest'
    typeVersion = 4
    position = @(
      2360,
      940
    )
    onError = 'continueRegularOutput'
    retryOnFail = $true
    maxTries = 2
    waitBetweenTries = 1000
    alwaysOutputData = $true
    credentials = [ordered]@{
      httpHeaderAuth = [ordered]@{
        id = '70cMtifwmTdIqY1l'
        name = 'Evolution apikey Kelvin 0380'
      }
    }
  },
  [ordered]@{
    parameters = [ordered]@{
      value = '={{ JSON.stringify($("Cuando lo Llama el Bot").first().json) }}'
      expire = $true
      ttl = 86400
      keyType = 'string'
      key = '={{ "efectivoPend:" + (($json.key && $json.key.id) || ($json.data && $json.data.key && $json.data.key.id) || "nada") }}'
      operation = 'set'
    }
    id = 'pub22000-0043-4a00-9a00-pubefred0001'
    name = 'Redis Guardar Efectivo Pendiente'
    type = 'n8n-nodes-base.redis'
    typeVersion = 1
    position = @(
      2600,
      940
    )
    onError = 'continueRegularOutput'
    credentials = [ordered]@{
      redis = [ordered]@{
        id = 'SKkvpS5A65SOcmJs'
        name = 'Redis memoria para Cambios JK'
      }
    }
  }
)

$connections = [ordered]@{
  'Cuando lo Llama el Bot' = [ordered]@{
    main = @(
      ,@(
        ,[ordered]@{
          node = 'Router Publicacion'
          type = 'main'
          index = 0
        }
      )
    )
  }
  'Router Publicacion' = [ordered]@{
    main = @(
      @(
        [ordered]@{
          node = 'Es Efectivo Confirmado?'
          type = 'main'
          index = 0
        },
        [ordered]@{
          node = 'Enviar Sticker Cliente'
          type = 'main'
          index = 0
        },
        [ordered]@{
          node = 'Registrar Operación'
          type = 'main'
          index = 0
        }
      ),
      @(
        ,[ordered]@{
          node = 'Publicar Correccion'
          type = 'main'
          index = 0
        }
      ),
      @(
        ,[ordered]@{
          node = 'Desempacar Filas Noche'
          type = 'main'
          index = 0
        }
      ),
      @(
        ,[ordered]@{
          node = 'Enviar Confirmacion Efectivo'
          type = 'main'
          index = 0
        }
      )
    )
  }
  'Es Efectivo Confirmado?' = [ordered]@{
    main = @(
      @(
        ,[ordered]@{
          node = 'Enviar Aviso Efectivo Grupo'
          type = 'main'
          index = 0
        }
      ),
      @(
        ,[ordered]@{
          node = 'Redis Leer ID Imagen'
          type = 'main'
          index = 0
        }
      )
    )
  }
  'Enviar Aviso Efectivo Grupo' = [ordered]@{
    main = @(
      ,@(
        ,[ordered]@{
          node = 'Leer Grupos de Pais'
          type = 'main'
          index = 0
        }
      )
    )
  }
  'Enviar Confirmacion Efectivo' = [ordered]@{
    main = @(
      ,@(
        ,[ordered]@{
          node = 'Redis Guardar Efectivo Pendiente'
          type = 'main'
          index = 0
        }
      )
    )
  }
  'Desempacar Filas Noche' = [ordered]@{
    main = @(
      ,@(
        ,[ordered]@{
          node = 'Guardar Operacion en Supabase'
          type = 'main'
          index = 0
        }
      )
    )
  }
  'Publicar Correccion' = [ordered]@{
    main = @(
      ,@(
        ,[ordered]@{
          node = 'Redis Guardar Publicacion Correccion'
          type = 'main'
          index = 0
        }
      )
    )
  }
  'Redis Guardar Publicacion Correccion' = [ordered]@{
    main = @(
      ,@(
        ,[ordered]@{
          node = 'Datos Correccion Supabase'
          type = 'main'
          index = 0
        }
      )
    )
  }
  'Datos Correccion Supabase' = [ordered]@{
    main = @(
      ,@(
        ,[ordered]@{
          node = 'Corregir Cuenta en Supabase'
          type = 'main'
          index = 0
        }
      )
    )
  }
  'Armar Fila Supabase' = [ordered]@{
    main = @(
      ,@(
        ,[ordered]@{
          node = 'Guardar Operacion en Supabase'
          type = 'main'
          index = 0
        }
      )
    )
  }
  'Redis Leer ID Imagen' = [ordered]@{
    main = @(
      ,@(
        ,[ordered]@{
          node = 'Separar Fotos'
          type = 'main'
          index = 0
        }
      )
    )
  }
  'Separar Fotos' = [ordered]@{
    main = @(
      ,@(
        ,[ordered]@{
          node = 'Re-descargar Imagen'
          type = 'main'
          index = 0
        }
      )
    )
  }
  'Re-descargar Imagen' = [ordered]@{
    main = @(
      ,@(
        ,[ordered]@{
          node = 'Enviar Imagen Grupo'
          type = 'main'
          index = 0
        }
      )
    )
  }
  'Enviar Imagen Grupo' = [ordered]@{
    main = @(
      ,@(
        [ordered]@{
          node = 'Separar Cuentas'
          type = 'main'
          index = 0
        },
        [ordered]@{
          node = 'Marcar Publicacion Imagen'
          type = 'main'
          index = 0
        }
      )
    )
  }
  'Separar Cuentas' = [ordered]@{
    main = @(
      ,@(
        ,[ordered]@{
          node = 'Enviar Cuenta Grupo'
          type = 'main'
          index = 0
        }
      )
    )
  }
  'Enviar Cuenta Grupo' = [ordered]@{
    main = @(
      ,@(
        ,[ordered]@{
          node = 'Marcar Publicacion Cuenta'
          type = 'main'
          index = 0
        }
      )
    )
  }
  'Marcar Publicacion Cuenta' = [ordered]@{
    main = @(
      ,@(
        [ordered]@{
          node = 'Revisar Montos'
          type = 'main'
          index = 0
        },
        [ordered]@{
          node = 'Armar Fila Supabase'
          type = 'main'
          index = 0
        }
      )
    )
  }
  'Revisar Montos' = [ordered]@{
    main = @(
      ,@(
        ,[ordered]@{
          node = 'Avisar Montos'
          type = 'main'
          index = 0
        }
      )
    )
  }
}

# ===== DETAL A GRUPOS DE PAIS (17/12, Kelvin) =====
# Cada cuenta de otro pais va al grupo de su pais (ver detal_paises.js); la captura sigue yendo a transferir.
. (Join-Path $PSScriptRoot 'detal_paises.ps1')
$destinoDetal = Get-DestinoDetalJs $PSScriptRoot $true
$nodoDe = { param($nom) $x = $nodes | Where-Object { $_.name -eq $nom }; if(-not $x){ throw ('No existe el nodo ' + $nom) }; $x }
$sep = & $nodoDe 'Separar Cuentas'
$sep.parameters.jsCode = $sep.parameters.jsCode.Replace('__DESTINO_DETAL__', $destinoDetal)
if(-not $sep.parameters.jsCode.Contains('const DESTINO_DETAL = (function(){')){ throw 'No quedo DESTINO_DETAL en Separar Cuentas' }
$TRANSFERIR = 'number: "593961230380-1601657528@g.us"'
# La cuenta va al grupo que eligio "Separar Cuentas" (o a transferir si no eligio ninguno)
$env = & $nodoDe 'Enviar Cuenta Grupo'
if(-not $env.parameters.jsonBody.Contains($TRANSFERIR)){ throw 'Enviar Cuenta Grupo ya no manda a transferir fijo: revisar' }
$env.parameters.jsonBody = $env.parameters.jsonBody.Replace($TRANSFERIR, 'number: ($json.grupo || "593961230380-1601657528@g.us")')
# La correccion vuelve al grupo donde la operadora pidio verificar
$pcor = & $nodoDe 'Publicar Correccion'
if(-not $pcor.parameters.jsonBody.Contains($TRANSFERIR)){ throw 'Publicar Correccion ya no manda a transferir fijo: revisar' }
$pcor.parameters.jsonBody = $pcor.parameters.jsonBody.Replace($TRANSFERIR, 'number: ($json.grupo || "593961230380-1601657528@g.us")')
# En Redis se anota tambien el grupo (lo usa la correccion si la operadora del pais pide verificar)
$mpc = & $nodoDe 'Marcar Publicacion Cuenta'
$fin = "json.idImagen }) }}"
if(($mpc.parameters.value.Split(@($fin), [StringSplitOptions]::None).Count - 1) -ne 1){ throw 'Marcar Publicacion Cuenta cambio: revisar' }
$mpc.parameters.value = $mpc.parameters.value.Replace($fin, 'json.idImagen, grupo: ($(''Separar Cuentas'').item.json.grupo || ''''), pais: ($(''Separar Cuentas'').item.json.pais || '''') }) }}')
$rgc = & $nodoDe 'Redis Guardar Publicacion Correccion'
$fin2 = 'json.publicacion }) }}'
if(($rgc.parameters.value.Split(@($fin2), [StringSplitOptions]::None).Count - 1) -ne 1){ throw 'Redis Guardar Publicacion Correccion cambio: revisar' }
$rgc.parameters.value = $rgc.parameters.value.Replace($fin2, 'json.publicacion, grupo: ($("Cuando lo Llama el Bot").first().json.grupo || "") }) }}')
# Nodo nuevo: los grupos de cada pais salen de grupos_mayor (los mismos del mayor; ningun numero de grupo en el codigo)
$supaCred = (& $nodoDe 'Guardar Operacion en Supabase').credentials
$nodes += [ordered]@{
  parameters = [ordered]@{ tableId = 'grupos_mayor'; operation = 'getAll'; returnAll = $true; resource = 'row' }
  id = 'pub22000-0030-4a00-9a00-pubgrupais01'
  name = 'Leer Grupos de Pais'
  type = 'n8n-nodes-base.supabase'
  typeVersion = 1
  position = @(2740, 400)
  alwaysOutputData = $true
  executeOnce = $true
  onError = 'continueRegularOutput'
  credentials = $supaCred
}
# Enviar Imagen Grupo -> Leer Grupos de Pais -> Separar Cuentas
$conImg = $connections['Enviar Imagen Grupo'].main[0]
$k = 0
foreach($c in $conImg){ if($c.node -eq 'Separar Cuentas'){ $c.node = 'Leer Grupos de Pais'; $k++ } }
if($k -ne 1){ throw 'No encontre Enviar Imagen Grupo -> Separar Cuentas' }
$connections['Leer Grupos de Pais'] = [ordered]@{ main = @( ,@( [ordered]@{ node = 'Separar Cuentas'; type = 'main'; index = 0 } ) ) }
# Nodo nuevo (28/12): una foto por cada deposito. Redis Leer ID Imagen -> Separar Fotos -> Re-descargar Imagen
$nodes += [ordered]@{
  parameters = [ordered]@{ jsCode = @'
__FRASE_VOUCHER__
// Una foto por cada deposito del cliente (28/12: mando $70 y $60 para una cuenta de $130 y al grupo solo paso la primera).
// "Revisar Operacion" ya saco las repetidas y las otras pantallas del mismo pago.
// Si no vienen los depositos, va la ultima imagen del chat, como siempre.
const ap = $('Cuando lo Llama el Bot').first().json || {};
const capsF = (ap.registro || {}).capturas || [];
const ids = [ap.idImagen].concat(capsF.map(c => c && c.id)).filter((x, i, a) => x && a.indexOf(x) === i);
// El papel que no se leyo bien va con una nota (frase_voucher_jk.js, 29/12)
const revisar = id => capsF.some(c => c && c.id === id && notaGrupoJK(c)) ? '\n' + NOTA_GRUPO_FRASE_JK : '';
if (!ids.length) ids.push(($input.first().json || {}).imgKeyId || '');
return ids.map((idFoto, i) => ({ json: { idFoto, texto: 'Cliente: ' + ap.nombreMostrar + (ids.length > 1 ? ' (depósito ' + (i + 1) + ' de ' + ids.length + ')' : '') + revisar(idFoto) }, pairedItem: { item: 0 } }));
'@ }
  id = 'pub22000-0050-4a00-9a00-pubsepfotos1'
  name = 'Separar Fotos'
  type = 'n8n-nodes-base.code'
  typeVersion = 2
  position = @(2560, 380)
}
# En Redis se anota tambien CUAL comprobante del cliente es cada foto (28/12): cuando la operadora reacciona a la foto, "Grupos de
# Operadoras" le marca ese mismo comprobante al cliente (cayo / no cayo).
$mpi = & $nodoDe 'Marcar Publicacion Imagen'
if(($mpi.parameters.value.Split(@($fin), [StringSplitOptions]::None).Count - 1) -ne 1){ throw 'Marcar Publicacion Imagen cambio: revisar' }
$mpi.parameters.value = $mpi.parameters.value.Replace($fin, 'json.idImagen, idFoto: ($("Separar Fotos").all()[$itemIndex] || { json: {} }).json.idFoto || "" }) }}')
$fraseJs = [System.IO.File]::ReadAllText((Join-Path $PSScriptRoot 'frase_voucher_jk.js'), [System.Text.Encoding]::UTF8).TrimStart([char]0xFEFF).TrimEnd()
$sepFotos = & $nodoDe 'Separar Fotos'
$sepFotos.parameters.jsCode = $sepFotos.parameters.jsCode.Replace('__FRASE_VOUCHER__', $fraseJs)
if(-not $sepFotos.parameters.jsCode.Contains('const NOTA_GRUPO_FRASE_JK')){ throw 'No quedo la frase del voucher en Separar Fotos' }
# (30/12) El cliente corrigio la cuenta de un envio que todavia no sale (llego de noche): solo se cambia su fila, no se publica nada.
$rp = & $nodoDe 'Router Publicacion'
$rp.parameters.rules.values += [ordered]@{ conditions = [ordered]@{ options = [ordered]@{ typeValidation = 'loose'; leftValue = ''; caseSensitive = $true }
  conditions = @( ,[ordered]@{ id = 'pub-corrige-espera'; leftValue = '={{ $json.modoPublicar }}'; rightValue = 'correccion_espera'; operator = [ordered]@{ operation = 'equals'; type = 'string' } } ); combinator = 'and' }; renameOutput = $true; outputKey = 'correccion_espera' }
if($connections['Router Publicacion'].main.Count -ne ($rp.parameters.rules.values.Count - 1)){ throw 'Las salidas del Router Publicacion no cuadran: revisar' }
$connections['Router Publicacion'].main += ,@( [ordered]@{ node = 'Datos Correccion Supabase'; type = 'main'; index = 0 } )
# ===== LO DEL DETAL QUE SALE POR UN GRUPO DEL MAYOR (30/12, Kelvin; reglas en detal_por_mayor_jk.js) =====
# 1) la foto del deposito dice por donde sale (por eso las cuentas se separan ANTES de publicar la foto);
# 2) el grupo del pais recibe los datos con el letrero BS NUEVO; 3) en transferir queda la copia de constancia;
# 4) Redis enlaza los dos mensajes. Lo mismo con los datos corregidos.
$porMayorJs = [System.IO.File]::ReadAllText((Join-Path $PSScriptRoot 'detal_por_mayor_jk.js'), [System.Text.Encoding]::UTF8).TrimStart([char]0xFEFF).TrimEnd()
$finSep = 'return repartidas.map(b => ({ json: b, pairedItem: { item: 0 } }));'
if(-not $sep.parameters.jsCode.Contains($finSep)){ throw 'Separar Cuentas cambio: revisar' }
$esperaJs = [System.IO.File]::ReadAllText((Join-Path $PSScriptRoot 'espera_moneda_jk.js'), [System.Text.Encoding]::UTF8).TrimStart([char]0xFEFF).TrimEnd()
$sep.parameters.jsCode = $porMayorJs + "`n" + $esperaJs + "`n" + $sep.parameters.jsCode.Replace($finSep, @'
// Al grupo del pais: el letrero BS NUEVO y el nombre. La copia de transferir es el mensaje de siempre del detal.
// (31/12) Si hoy no hay esa moneda, sale con la nota arriba y queda marcada para avisarle al cliente cuando haya (espera_moneda_jk.js).
repartidas = repartidas.map((b, i) => {
  const esp = buscaSinMonedaJK(ap.sinMoneda, b.destino), sale = Object.assign({}, b, b.grupo ? { copiaDetal: cuentasSep[i].cuenta, cuenta: textoGrupoPaisJK(b.textoPais, nombre) } : {});
  return esp ? Object.assign(sale, { cuenta: NOTA_ESPERA_JK(esp) + '\n' + sale.cuenta, esperaMoneda: { id: esp.id, nombre: esp.nombre, jid: String(ap.jid || '') } }) : sale;
});
return repartidas.map(b => ({ json: b, pairedItem: { item: 0 } }));
'@)
$sep.alwaysOutputData = $true      # sin cuentas igual se publica la foto
$codigoPub = { param($id, $nombre, $js, $x, $y) [ordered]@{ parameters = [ordered]@{ jsCode = $js }; id = $id; name = $nombre; type = 'n8n-nodes-base.code'; typeVersion = 2; position = @([int]$x, [int]$y) } }
$credEvoPub = (& $nodoDe 'Enviar Cuenta Grupo').credentials
$credRedPub = (& $nodoDe 'Marcar Publicacion Cuenta').credentials
$nodes += @(
  [ordered]@{ parameters = (& $nodoDe 'Es Efectivo Confirmado?').parameters; id = 'pub22000-0060-4a00-9a00-pubmayor0001'; name = '¿Va sin Foto?'; type = 'n8n-nodes-base.if'; typeVersion = 2; position = @(2740, 200) },
  (& $codigoPub 'pub22000-0061-4a00-9a00-pubmayor0002' 'Cuentas a Publicar' @'
// Las cuentas ya separadas, despues de las fotos.
return $('Separar Cuentas').all().filter(i => i.json && i.json.cuenta).map(i => ({ json: i.json, pairedItem: { item: 0 } }));
'@ 3000 200),
  (& $codigoPub 'pub22000-0062-4a00-9a00-pubmayor0003' 'Armar Copia Transferir' ($porMayorJs + @'

// La constancia en transferir de lo que salio por el grupo de un pais. Si WhatsApp no confirmo ese mensaje, se dice: nadie debe pagar a ciegas.
const ap = $('Cuando lo Llama el Bot').first().json || {}, enviadas = $('Enviar Cuenta Grupo').all();
return $('Cuentas a Publicar').all().map((it, i) => {
  const c = it.json, idPais = idMensajeJK((enviadas[i] || {}).json);
  if (!c.grupo) return null;
  const base = { jid: ap.jid, nombre: ap.nombreMostrar, idCuenta: c.idCuenta || ap.idCuenta || '', idCaptura: ap.idImagen || '' };
  return { json: { cuerpo: { number: TRANSFERIR_JK, text: idPais ? textoCopiaJK(c.copiaDetal, c.pais) : textoSinConfirmarJK(c.copiaDetal, c.pais) }, idPais, base, grupo: c.grupo, pais: c.pais }, pairedItem: { item: i } };
}).filter(Boolean);
'@) 3460 -80),
  [ordered]@{
    parameters = [ordered]@{ method = 'POST'; url = 'http://evolution-api:8080/message/sendText/BOT%20JK%20Kelvin'; authentication = 'genericCredentialType'; genericAuthType = 'httpHeaderAuth'
      sendHeaders = $true; headerParameters = [ordered]@{ parameters = @( ,[ordered]@{ name = 'Content-Type'; value = 'application/json' } ) }; sendBody = $true; specifyBody = 'json'; jsonBody = '={{ JSON.stringify($json.cuerpo) }}'; options = @{} }
    id = 'pub22000-0063-4a00-9a00-pubmayor0004'; name = 'Enviar Copia Transferir'; type = 'n8n-nodes-base.httpRequest'; typeVersion = 4; position = @(3700, -80)
    onError = 'continueRegularOutput'; retryOnFail = $true; maxTries = 2; waitBetweenTries = 1000; alwaysOutputData = $true; credentials = $credEvoPub
  },
  (& $codigoPub 'pub22000-0064-4a00-9a00-pubmayor0005' 'Enlazar Copia' ($porMayorJs + @'

// Que mensaje del pais y que copia son la MISMA transferencia, y de que cliente (grupoMsg, 48 h).
let arm = [];
try { arm = $('Armar Copia Transferir').all(); } catch(e){}
if (!arm.length) try { arm = $('Armar Copia Correccion').all(); } catch(e){}
return enlazarJK(arm.map(i => i.json), $input.all().map(i => i.json)).map(v => ({ json: v, pairedItem: { item: 0 } }));
'@) 3940 -80),
  [ordered]@{
    parameters = [ordered]@{ operation = 'set'; key = '={{ $json.clave }}'; value = '={{ $json.valor }}'; keyType = 'string'; expire = $true; ttl = 172800 }
    id = 'pub22000-0065-4a00-9a00-pubmayor0006'; name = 'Redis Guardar Enlace'; type = 'n8n-nodes-base.redis'; typeVersion = 1; position = @(4180, -80)
    onError = 'continueRegularOutput'; credentials = $credRedPub
  },
  # Los datos corregidos
  [ordered]@{
    parameters = [ordered]@{ operation = 'get'; key = '={{ ''grupoMsg:'' + ($json.publicacion || ''nada'') }}'; propertyName = 'pubVieja'; keyType = 'string'; options = @{} }
    id = 'pub22000-0066-4a00-9a00-pubmayor0007'; name = 'Redis Leer Publicacion Vieja'; type = 'n8n-nodes-base.redis'; typeVersion = 1; position = @(1900, 900)
    onError = 'continueRegularOutput'; alwaysOutputData = $true; credentials = $credRedPub
  },
  (& $codigoPub 'pub22000-0067-4a00-9a00-pubmayor0008' 'Armar Correccion' ($porMayorJs + @'

// En transferir la correccion sale igual que siempre. Si la cuenta esta en el grupo de un pais, ahi va con su letrero (y la copia, a transferir).
const c = $('Cuando lo Llama el Bot').first().json || {};
let p = {};
try { const v = ($('Redis Leer Publicacion Vieja').first().json || {}).pubVieja; p = (typeof v === 'string' ? JSON.parse(v) : v) || {}; } catch(e){ p = {}; }
const grupo = String(c.grupo || '') === TRANSFERIR_JK ? '' : String(c.grupo || '');
if (!grupo) return [{ json: Object.assign({}, c, { grupo: '' }) }];
const titulo = String(c.texto || '').split('\n')[0], pais = String(c.pais || p.pais || ''), datos = c.datos + (c.cola || '');
const monto = typeof c.monto === 'number' ? ' - $' + c.monto : '';
return [{ json: Object.assign({}, c, { grupo, pais, texto: titulo + '\n' + TITULO_PAIS_JK + '\nCliente: ' + c.nombre + monto + '\n\n' + datos,
                                       copia: titulo + '\n' + tituloCopiaJK(pais) + '\n' + c.nombre + monto + '\n\n' + c.datos }) }];
'@) 2140 900),
  (& $codigoPub 'pub22000-0068-4a00-9a00-pubmayor0009' 'Armar Copia Correccion' ($porMayorJs + @'

const c = $('Armar Correccion').first().json || {}, idPais = idMensajeJK($('Publicar Correccion').first().json);
if (!c.grupo) return [];
return [{ json: { cuerpo: { number: TRANSFERIR_JK, text: idPais ? c.copia : textoSinConfirmarJK(c.copia, c.pais) }, idPais, grupo: c.grupo, pais: c.pais,
  base: { jid: c.jid, nombre: c.nombre, idCuenta: c.idCuenta || '', idCaptura: c.idCaptura || '', publicacion: c.publicacion } } }];
'@) 2688 560)
)
# Redis Leer ID Imagen (o el aviso de efectivo) -> Leer Grupos de Pais -> Separar Cuentas -> fotos (si lleva) -> cuentas
$unePub = { param($de, $a) $r = @(); foreach ($sal in $a) { $r += ,@( $sal | ForEach-Object { [ordered]@{ node = $_; type = 'main'; index = 0 } } ) }; $connections[$de] = [ordered]@{ main = $r } }
& $unePub 'Redis Leer ID Imagen' @( ,@('Leer Grupos de Pais') )
& $unePub 'Separar Cuentas' @( ,@('¿Va sin Foto?') )
& $unePub '¿Va sin Foto?' @( @('Cuentas a Publicar'), @('Separar Fotos') )
& $unePub 'Enviar Imagen Grupo' @( ,@('Marcar Publicacion Imagen', 'Cuentas a Publicar') )
& $unePub 'Cuentas a Publicar' @( ,@('Enviar Cuenta Grupo') )
& $unePub 'Marcar Publicacion Cuenta' @( ,@('Armar Copia Transferir', 'Revisar Montos', 'Armar Fila Supabase') )
& $unePub 'Armar Copia Transferir' @( ,@('Enviar Copia Transferir') )
& $unePub 'Armar Copia Correccion' @( ,@('Enviar Copia Transferir') )
& $unePub 'Enviar Copia Transferir' @( ,@('Enlazar Copia') )
& $unePub 'Enlazar Copia' @( ,@('Redis Guardar Enlace') )
if($connections['Router Publicacion'].main[1][0].node -ne 'Publicar Correccion'){ throw 'La salida correccion del Router cambio: revisar' }
$connections['Router Publicacion'].main[1][0].node = 'Redis Leer Publicacion Vieja'
& $unePub 'Redis Leer Publicacion Vieja' @( ,@('Armar Correccion') )
& $unePub 'Armar Correccion' @( ,@('Publicar Correccion') )
& $unePub 'Redis Guardar Publicacion Correccion' @( ,@('Armar Copia Correccion', 'Datos Correccion Supabase') )
# "Marcar Publicacion Cuenta" toma cada cuenta del nodo que la manda, no del que la separo (en el medio estan las fotos)
$mpc.parameters.value = $mpc.parameters.value.Replace('$(''Separar Cuentas'').item', '$(''Cuentas a Publicar'').item')
$antesF = 'return ids.map((idFoto, i) => ({ json: { idFoto, texto: ''Cliente: '' + ap.nombreMostrar'
$finF = ' + revisar(idFoto) }, pairedItem'
$imgF = '($input.first().json || {}).imgKeyId'
foreach($x in @($antesF, $finF, $imgF)){ if(-not $sepFotos.parameters.jsCode.Contains($x)){ throw ('Separar Fotos cambio: ' + $x) } }
$sepFotos.parameters.jsCode = $porMayorJs + "`n" + $sepFotos.parameters.jsCode.Replace($imgF, '($(''Redis Leer ID Imagen'').first().json || {}).imgKeyId').Replace($finF, ' + porMayor' + $finF).Replace($antesF,
  "// (30/12) Debajo del nombre, por donde sale: `"🇨🇴 Colombia · sale por el Mayor`"`nconst porMayor = salePorMayorJK(`$('Separar Cuentas').all().map(i => i.json).filter(c => c && c.grupo).map(c => c.pais));`n" + $antesF)
$dcs = & $nodoDe 'Datos Correccion Supabase'
$viejoDcs = 'cuentas: [{ id: v.idCuenta || '''', texto: v.datos, monto: v.monto }],'
if(-not $dcs.parameters.jsCode.Contains($viejoDcs)){ throw 'Datos Correccion Supabase cambio: revisar' }
$dcs.parameters.jsCode = $dcs.parameters.jsCode.Replace($viejoDcs, 'cuentas: [Object.assign({ id: v.idCuenta || '''', texto: v.datos, monto: v.monto }, v.grupo ? { grupo: v.grupo } : {}, v.grupoPais ? { pais: v.pais || '''', grupoPais: v.grupoPais, textoPais: v.textoPais || '''' } : {}, v.esperaMoneda ? { esperaMoneda: v.esperaMoneda } : {})],')
# ===== HOY NO HAY ESA MONEDA (31/12, Kelvin; reglas en espera_moneda_jk.js) ===== sin el sticker de PEDIDO APROBADO
$nodes += [ordered]@{
  parameters = @{ conditions = @{ boolean = @( ,@{ value1 = '={{ ($json.sinMoneda || []).length > 0 }}'; value2 = '={{true}}' } ) } }
  id = 'pub22000-0069-4a00-9a00-pubespera001'; name = '¿Falta la Moneda?'; type = 'n8n-nodes-base.if'; typeVersion = 1; position = @(2160, 500)
}
$cablesPub = $connections['Router Publicacion'].main[0]
$cableSt = $cablesPub | Where-Object { $_.node -eq 'Enviar Sticker Cliente' }
if(-not $cableSt){ throw 'El Router ya no manda al sticker: revisar' }
$cableSt.node = '¿Falta la Moneda?'
$connections['¿Falta la Moneda?'] = [ordered]@{ main = @( @(), @( ,[ordered]@{ node = 'Enviar Sticker Cliente'; type = 'main'; index = 0 } ) ) }
# La nota del workflow
$nota = & $nodoDe 'Nota'
$nota.parameters.content = $nota.parameters.content.TrimEnd() + [string][char]10 + [string][char]10 + "**Detal a grupos de pais (17/12):** las cuentas de Colombia, Peru, Chile, Argentina, Brasil, Mexico, Panama, Paraguay y Cuba van al grupo de su pais (de grupos_mayor) con el monto en moneda local; Venezuela, Banesco, Ecuador y las cajas siguen en transferir. La captura siempre va a transferir; si el cliente mandó varios depósitos, van TODAS las fotos (28/12, nodo Separar Fotos). **Sale por el mayor (30/12):** el dinero sale SOLO en el grupo del pais (tambien ZELLE), con el letrero BS NUEVO; en transferir queda una copia de constancia y Redis enlaza los dos mensajes (detal_por_mayor_jk.js)."

$wf = [ordered]@{
  name = 'Bot JK - Publicar y Registrar Operacion'
  nodes = $nodes
  connections = $connections
  settings = [ordered]@{ executionOrder = 'v1'; timezone = 'America/Guayaquil' }
}
$salida = Join-Path $PSScriptRoot 'workflow_operacion_publicar.json'
$json = $wf | ConvertTo-Json -Depth 40
[System.IO.File]::WriteAllText($salida, $json, (New-Object System.Text.UTF8Encoding($false)))
Write-Host ('JSON generado: ' + $salida + ' | nodos: ' + $nodes.Count)
