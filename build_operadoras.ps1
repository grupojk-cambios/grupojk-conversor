# ============================================================================
#  WORKFLOW "Bot JK - Grupos de Operadoras"  (Cambios JK - Fase 1)
# ============================================================================
#  Sub-workflow independiente para entregas de comprobantes, foto suelta y
#  "verificar datos" en el grupo de TRANSFERIR.
#
#  Genera workflow_operadoras.json. Se sube con scripts\desplegar_operadoras.ps1.
#  IMPORTANTE: guardar SIEMPRE con BOM UTF-8 (PowerShell 5.1 lo necesita).
# ============================================================================
$ErrorActionPreference = 'Stop'

$nodes = @(
  [ordered]@{
    parameters = [ordered]@{
      content = @'
## Bot JK - Grupos de Operadoras

Atiende las acciones del grupo de TRANSFERIR y de los grupos de país cuando lo llama el bot principal:
- **entregar**: entrega el comprobante citado al cliente (revisa si ya se entregó, valida con IA si cuadra el monto/cuenta y manda confirmación + sticker).
- **recordarFoto**: guarda en Redis la última foto suelta de la operadora por si luego cita con un punto. Si cita con un punto y no hay foto, avisa en el grupo.
- **sale por el mayor (30/12)**: si la cuenta salió por el grupo de un país, el capture vuelve también a TRANSFERIR citando la copia de constancia, y se confirma en los dos. Si llega un capture sin citar y coincide con una cuenta del detal pendiente ahí, a los 2 minutos pide que lo citen (nunca adivina).
- **depósito (28/12)**: la operadora reacciona a la FOTO de un depósito. Cualquier emoji = sí cayó: ✅ en el comprobante del cliente. Solo la X = no cayó: ❌ y un mensaje para que lo verifique. Espera 20 segundos por si corrige el emoji.
- **cuentaVentas (28/12)**: Carolina (o Kelvin en ese chat) le pone un emoji a la cuenta que le pasó el bot. Cualquier emoji = esa cuenta sale a VENTAS MAYOR, una vez; la X = esa cuenta no sirve: el bot pasa a la que sigue en la hoja (también para los clientes del mayor), se la manda a Carolina y avisa. Espera 20 segundos por si corrige. (29/12) Si escribe **usemos la de ayer** (o un banco o titular), pone esa sin esperar, y mañana sigue el orden sin saltarse ninguna. Un día CERRADO no sale ni se cambia ninguna, y se lo dice, salvo la que Kelvin puso ese día con "hoy pasa la...".
- **verificar**: la operadora citó una cuenta para "verificar/corregir datos"; marca la operación y le pide los datos corregidos al cliente.

Se mantiene inactivo hasta que Kelvin lo publique manualmente en n8n.
'@
      height = 400
      width = 520
      color = 4
    }
    id = 'op110000-0000-4a00-9a00-opnota000001'
    name = 'Nota'
    type = 'n8n-nodes-base.stickyNote'
    typeVersion = 1
    position = @(
      -1500,
      -1100
    )
  },
  [ordered]@{
    parameters = [ordered]@{
      inputSource = 'passthrough'
    }
    id = 'op110000-0001-4a00-9a00-optrig000001'
    name = 'Cuando lo Llama el Bot'
    type = 'n8n-nodes-base.executeWorkflowTrigger'
    typeVersion = 1.1
    position = @(
      -1500,
      -700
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
                  id = 'op-entregar'
                  leftValue = '={{ $json.accionPausa }}'
                  rightValue = 'entregar'
                  operator = [ordered]@{
                    operation = 'equals'
                    type = 'string'
                  }
                }
              )
              combinator = 'and'
            }
            renameOutput = $true
            outputKey = 'entregar'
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
                  id = 'op-recfoto'
                  leftValue = '={{ $json.accionPausa }}'
                  rightValue = 'recordarFoto'
                  operator = [ordered]@{
                    operation = 'equals'
                    type = 'string'
                  }
                }
              )
              combinator = 'and'
            }
            renameOutput = $true
            outputKey = 'recordarFoto'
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
                  id = 'op-verificar'
                  leftValue = '={{ $json.accionPausa }}'
                  rightValue = 'verificar'
                  operator = [ordered]@{
                    operation = 'equals'
                    type = 'string'
                  }
                }
              )
              combinator = 'and'
            }
            renameOutput = $true
            outputKey = 'verificar'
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
                  id = 'op-efectivo'
                  leftValue = '={{ $json.accionPausa }}'
                  rightValue = 'efectivo'
                  operator = [ordered]@{
                    operation = 'equals'
                    type = 'string'
                  }
                }
              )
              combinator = 'and'
            }
            renameOutput = $true
            outputKey = 'efectivo'
          }
        )
      }
    }
    id = 'op110000-0002-4a00-9a00-opswitch0001'
    name = 'Router Operadoras'
    type = 'n8n-nodes-base.switch'
    typeVersion = 3.2
    position = @(
      -1300,
      -700
    )
  },
  [ordered]@{
    parameters = [ordered]@{
      value = '={{ $json.idFoto }}'
      expire = $true
      ttl = 600
      keyType = 'string'
      key = '={{ $json.claveFoto }}'
      operation = 'set'
    }
    id = 'd0e1f2a3-0000-4b00-9000-guardafoto001'
    name = 'Redis Guardar Ultima Foto'
    type = 'n8n-nodes-base.redis'
    typeVersion = 1
    position = @(
      60,
      -660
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
      operation = 'get'
      key = '={{ $(''Cuando lo Llama el Bot'').first().json.claveFoto }}'
      propertyName = 'ultimaFoto'
      keyType = 'string'
      options = @{}
    }
    id = 'd0e1f2a3-0000-4b00-9000-leerfoto00001'
    name = 'Redis Leer Ultima Foto'
    type = 'n8n-nodes-base.redis'
    typeVersion = 1
    position = @(
      300,
      -500
    )
    onError = 'continueRegularOutput'
    alwaysOutputData = $true
    credentials = [ordered]@{
      redis = [ordered]@{
        id = 'SKkvpS5A65SOcmJs'
        name = 'Redis memoria para Cambios JK'
      }
    }
  },
  [ordered]@{
    parameters = [ordered]@{
      conditions = [ordered]@{
        boolean = @(
          ,[ordered]@{
            value2 = '={{true}}'
            value1 = '={{ $json.accion === ''repetido'' || $json.accion === ''sinFoto'' }}'
          }
        )
      }
    }
    id = 'd0e1f2a3-0000-4b00-9000-esrepetido001'
    name = 'Ya Se Entrego?'
    type = 'n8n-nodes-base.if'
    typeVersion = 1
    position = @(
      460,
      -420
    )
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
      jsonBody = '={{ JSON.stringify({ number: $json.jidGrupo, text: ("OJO: " + $json.aviso), quoted: { key: { id: $json.stanzaId } } }) }}'
      genericAuthType = 'httpHeaderAuth'
      authentication = 'genericCredentialType'
    }
    id = 'd0e1f2a3-0000-4b00-9000-avisarepeti01'
    name = 'Avisar Repetido'
    type = 'n8n-nodes-base.httpRequest'
    typeVersion = 4
    position = @(
      620,
      -360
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
      conditions = [ordered]@{
        boolean = @(
          ,[ordered]@{
            value2 = '={{true}}'
            value1 = '={{ !!$json.error }}'
          }
        )
      }
    }
    id = 'd0e1f2a3-0000-4b00-9000-fallocita0001'
    name = 'Fallo la Cita?'
    type = 'n8n-nodes-base.if'
    typeVersion = 1
    position = @(
      860,
      -560
    )
  },
  [ordered]@{
    parameters = [ordered]@{
      specifyBody = 'json'
      url = 'http://evolution-api:8080/message/sendMedia/BOT%20JK%20Kelvin'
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
      jsonBody = '={{ JSON.stringify({ number: $("Revisar Pedido").first().json.jid, mediatype: "image", mimetype: ($("Bajar Foto Operadora").first().json.mimetype || "image/jpeg"), media: $("Bajar Foto Operadora").first().json.base64 }) }}'
      genericAuthType = 'httpHeaderAuth'
      authentication = 'genericCredentialType'
    }
    id = 'd0e1f2a3-0000-4b00-9000-envsincita001'
    name = 'Enviar Comprobante sin Cita'
    type = 'n8n-nodes-base.httpRequest'
    typeVersion = 4
    position = @(
      1020,
      -620
    )
    onError = 'continueRegularOutput'
    retryOnFail = $true
    maxTries = 3
    waitBetweenTries = 1500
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
      conditions = [ordered]@{
        boolean = @(
          ,[ordered]@{
            value2 = '={{true}}'
            value1 = '={{ !!$json.error }}'
          }
        )
      }
    }
    id = 'd0e1f2a3-0000-4b00-9000-fallocitag001'
    name = 'Fallo la Cita del Grupo?'
    type = 'n8n-nodes-base.if'
    typeVersion = 1
    position = @(
      1340,
      -500
    )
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
      jsonBody = '={{ JSON.stringify({ number: $("Revisar Pedido").first().json.jidGrupo, text: ("Enviado a " + $("Revisar Pedido").first().json.nombre + " OK") }) }}'
      genericAuthType = 'httpHeaderAuth'
      authentication = 'genericCredentialType'
    }
    id = 'd0e1f2a3-0000-4b00-9000-confsincita01'
    name = 'Confirmar sin Cita'
    type = 'n8n-nodes-base.httpRequest'
    typeVersion = 4
    position = @(
      1500,
      -560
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
      operation = 'get'
      key = '={{ $json.claveGrupoMsg }}'
      propertyName = 'pedido'
      keyType = 'string'
      options = @{}
    }
    id = 'd0e1f2a3-0000-4b00-9000-leerpublic001'
    name = 'Redis Leer Publicacion'
    type = 'n8n-nodes-base.redis'
    typeVersion = 1
    position = @(
      60,
      -500
    )
    onError = 'continueRegularOutput'
    alwaysOutputData = $true
    credentials = [ordered]@{
      redis = [ordered]@{
        id = 'SKkvpS5A65SOcmJs'
        name = 'Redis memoria para Cambios JK'
      }
    }
  },
  [ordered]@{
    parameters = [ordered]@{
      operation = 'get'
      # La marca es de la publicacion ORIGINAL: vale igual si citan la copia de transferir o los datos corregidos (30/12)
      key = '={{ "entregado:" + ((JSON.parse($json.pedido || "{}") || {}).publicacion || $(''Cuando lo Llama el Bot'').first().json.stanzaId) }}'
      propertyName = 'entregado'
      keyType = 'string'
      options = @{}
    }
    id = 'd0e1f2a3-0000-4b00-9000-leerentreg001'
    name = 'Redis Leer Entregado'
    type = 'n8n-nodes-base.redis'
    typeVersion = 1
    position = @(
      220,
      -500
    )
    onError = 'continueRegularOutput'
    alwaysOutputData = $true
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
// La operadora respondio una publicacion del grupo. Aqui se decide que hacer.
//
// Se entrega SOLO si el mensaje que cito es una publicacion que hizo el bot: esa es toda la
// autorizacion. Si cito cualquier otra cosa, no hay nada guardado y no pasa nada, en silencio.
const base = $('Cuando lo Llama el Bot').first().json;

let crudo = '';
try { crudo = $('Redis Leer Publicacion').first().json.pedido || ''; } catch(e){}
if (!crudo) return [];               // no es una publicacion del bot

let p = null;
try { p = (typeof crudo === 'string') ? JSON.parse(crudo) : crudo; } catch(e){}
if (!p || !p.jid) return [];

// Si citaron el AVISO de "este comprobante NO cuadra" (Fase B), ese aviso trae la publicacion original:
// la entrega, el "Enviado a ... OK" y la fila de Supabase son los de esa publicacion.
const publicacion = String(p.publicacion || base.stanzaId || '');
const comun = {
  jid: p.jid,
  nombre: p.nombre || 'el cliente',
  idCuenta: p.idCuenta || '',        // para citarle el mensaje donde dio sus datos bancarios
  idCaptura: p.idCaptura || '',      // la captura del deposito: con ella se buscan sus cuentas en Supabase
  stanzaId: publicacion,             // la publicacion citada, para citarla al confirmar
  claveEntregado: p.publicacion ? ('entregado:' + publicacion) : base.claveEntregado,
  jidGrupo: base.jidGrupo,
  // "forzar" solo vale respondiendo el aviso: ahi la operadora ya vio que no cuadraba.
  forzar: !!(base.forzar && p.publicacion)
};

// Ya se le mando? No se repite, pero ahora SI se avisa: antes se quedaba callado y la
// operadora no sabia si habia salido o no.
let yaSeEntrego = '';
try { yaSeEntrego = $('Redis Leer Entregado').first().json.entregado || ''; } catch(e){}
if (yaSeEntrego){
  return [{ json: Object.assign({}, comun, { accion: 'repetido',
    aviso: 'Este comprobante ya se le envio a ' + comun.nombre + '. No hace falta mandarlo de nuevo.' }) }];
}

// Que foto se manda: la del propio mensaje si la operadora cito CON la foto, o la ultima
// que mando suelta si cito con un punto.
let idFoto = String(base.idFoto || '');
if (!idFoto && p.idFotoOperadora) idFoto = String(p.idFotoOperadora);   // "forzar": la misma foto que no cuadraba
if (!idFoto){
  try { idFoto = String($('Redis Leer Ultima Foto').first().json.ultimaFoto || ''); } catch(e){}
}
// En los grupos de pais tambien pasan fotos del MAYOR: si la foto no vino en este mismo mensaje, solo se entrega si se
// comprueba que es de esa cuenta (nodo "Revisar Comprobante").
comun.exigirVerificar = !base.idFoto && !!base.grupoDePais;
if (!idFoto){
  // Cito sin foto y no hay ninguna suya reciente. Antes se quedaba callado y nadie se enteraba (22/12). Se avisa solo si
  // lo que escribio da la entrega por hecha ("." o "listo", "enviado"...). Un "ok" o un "voy" no dispara el aviso.
  const t = String(base.textoCita || '').trim();
  const daPorHecho = /^[.\s]+$/.test(t) || /^(listo|lista|enviad[oa]|pagad[oa]|hecho|forzar)\b/i.test(t);
  if (!daPorHecho) return [];
  return [{ json: Object.assign({}, comun, { accion: 'sinFoto',
    aviso: 'No encontre la foto del comprobante de ' + comun.nombre + ', asi que NO se le mando nada. '
      + 'Responde la cuenta con la foto en ese mismo mensaje.' }) }];
}

return [{ json: Object.assign({}, comun, { accion: 'entregar', idFoto }) }];
'@
    }
    type = 'n8n-nodes-base.code'
    typeVersion = 2
    position = @(
      380,
      -500
    )
    id = 'd0e1f2a3-0000-4b00-9000-revisarped001'
    name = 'Revisar Pedido'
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
    id = 'd0e1f2a3-0000-4b00-9000-bajarfoto0001'
    name = 'Bajar Foto Operadora'
    type = 'n8n-nodes-base.httpRequest'
    typeVersion = 4
    position = @(
      540,
      -500
    )
    onError = 'continueRegularOutput'
    retryOnFail = $true
    maxTries = 3
    waitBetweenTries = 1500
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
// Convierte el base64 de la imagen (de Evolution) en binario para GPT-4o vision.
const b64 = $json.base64;
if(!b64) return [{ json: { sinImagen: true } }];
return [{ json: { mimetype: $json.mimetype || 'image/jpeg' }, binary: { data: { data: b64, mimeType: $json.mimetype || 'image/jpeg', fileName: 'img.jpg' } } }];
'@
    }
    type = 'n8n-nodes-base.code'
    typeVersion = 2
    position = @(
      592,
      -752
    )
    id = 'a1b2c3d4-0013-4e00-9a00-faseb0000013'
    name = 'Foto Operadora a Binario'
    onError = 'continueRegularOutput'
  },
  [ordered]@{
    parameters = [ordered]@{
      text = 'Esta imagen es el comprobante de una transferencia que hizo una casa de cambio HACIA un beneficiario (transferencia bancaria, pago movil, Zelle, Binance, Nequi, etc.). Lee SOLO los datos del DESTINO (quien RECIBE el dinero), nunca los de quien envia. Responde SOLO JSON valido, sin texto extra: {"es_comprobante": true|false, "cuenta_destino": "numero de cuenta o telefono del destino tal como aparece (con asteriscos si esta oculto)", "cedula_destino": "", "titular_destino": "nombre de quien recibe", "banco_destino": "", "correo_destino": "", "billetera_destino": "", "monto": "", "moneda": "", "referencia": ""}. Si un dato no aparece, dejalo vacio. No inventes nada. es_comprobante = false si no es un comprobante de pago (por ejemplo, una foto de dinero en efectivo o de una persona).'
      inputType = 'base64'
      modelId = [ordered]@{
        mode = 'list'
        __rl = $true
        cachedResultName = 'gpt-4o'
        value = 'gpt-4o'
      }
      resource = 'image'
      options = @{}
      operation = 'analyze'
      binaryPropertyName = 'data'
    }
    id = 'a1b2c3d4-0014-4e00-9a00-faseb0000014'
    name = 'Leer Comprobante Operadora'
    type = '@n8n/n8n-nodes-langchain.openAi'
    typeVersion = 1.8
    position = @(
      768,
      -752
    )
    onError = 'continueRegularOutput'
    retryOnFail = $true
    maxTries = 2
    waitBetweenTries = 2000
    alwaysOutputData = $true
    credentials = [ordered]@{
      openAiApi = [ordered]@{
        id = '44lRGIyEnSk1lMc5'
        name = 'cambios jk para n8n'
      }
    }
  },
  [ordered]@{
    parameters = [ordered]@{
      tableId = 'transacciones_detal_por_whatsapp'
      limit = 20
      filterString = '={{ ''id_msg_captura=eq.'' + ($(''Revisar Pedido'').first().json.idCaptura || ''sin-dato'') }}'
      resource = 'row'
      filterType = 'string'
      operation = 'getAll'
      returnAll = $false
    }
    id = 'a1b2c3d4-0015-4e00-9a00-faseb0000015'
    name = 'Leer Cuentas de la Operacion'
    type = 'n8n-nodes-base.supabase'
    typeVersion = 1
    position = @(
      944,
      -752
    )
    onError = 'continueRegularOutput'
    alwaysOutputData = $true
    credentials = [ordered]@{
      supabaseApi = [ordered]@{
        id = 'JCvvp9JkZ15OpA9E'
        name = 'Supabase Cambios JK'
      }
    }
  },
  [ordered]@{
    parameters = [ordered]@{
      jsCode = @'
// ===== FASE B: ¿EL COMPROBANTE DE LA OPERADORA CUADRA CON LA CUENTA DEL CLIENTE? =====
// Antes de mandarle al cliente la foto que devolvio la operadora, se lee (GPT-4o, "Leer Comprobante
// Operadora") y se compara con la cuenta destino de ESA publicacion: numero de cuenta o telefono,
// cedula, correo, billetera y titular. Lo que se quiere atrapar es el error grave: mandarle a un
// cliente el comprobante de otro, por citar la publicacion equivocada.
//   - algun dato coincide                  -> se entrega
//   - los datos se contradicen             -> NO se entrega y se avisa en el grupo
//   - no se pudo leer o no hay que comparar -> se entrega, como antes (una foto borrosa o una foto
//                                             de una entrega en efectivo no frena la entrega)
//   - la operadora respondio el aviso con "forzar" -> se entrega igual
// El monto NO se compara: la cuenta suele estar en dolares y el comprobante en bolivares o pesos.
const ped = $('Revisar Pedido').first().json || {};

let leido = {};
try {
  const r = $('Leer Comprobante Operadora').first().json || {};
  const t = String(r.content || r.text || '').replace(/```json/gi, '').replace(/```/g, '').trim();
  const a = t.indexOf('{'), z = t.lastIndexOf('}');
  if (a !== -1 && z > a) leido = JSON.parse(t.slice(a, z + 1)) || {};
} catch(e){ leido = {}; }
if (!leido || typeof leido !== 'object') leido = {};

let filas = [];
try { filas = $('Leer Cuentas de la Operacion').all().map(i => i.json).filter(r => r && r.id && !r.error); } catch(e){ filas = []; }
const listaDe = v => { if (Array.isArray(v)) return v; try { const x = JSON.parse(v); return Array.isArray(x) ? x : []; } catch(e){ return []; } };
const cuentaDe = r => (r ? (listaDe(r.cuentas)[0] || {}) : {});

// ---------- comparar ----------
const COMUNES = new Set(['banco', 'bank', 'cuenta', 'cta', 'ahorro', 'ahorros', 'corriente', 'cedula', 'titular', 'nombre', 'pago',
  'movil', 'telefono', 'numero', 'nro', 'monto', 'usd', 'dolares', 'dolar', 'bolivares', 'pesos', 'soles', 'transferencia', 'cliente',
  'venezuela', 'venezolano', 'colombia', 'ecuador', 'peru', 'panama', 'chile', 'mexico', 'zelle', 'binance', 'nequi', 'daviplata',
  'bancolombia', 'davivienda', 'pichincha', 'guayaquil', 'produbanco', 'pacifico', 'bolivariano', 'internacional', 'austro', 'machala',
  'banesco', 'mercantil', 'provincial', 'bdv', 'bicentenario', 'bancamiga', 'bnc', 'exterior', 'tesoro', 'sofitasa', 'plaza',
  'activo', 'banplus', 'caroni', 'banfanb', 'venezolana', 'interbank', 'bcp', 'scotiabank', 'yape', 'plin', 'nacional', 'credito',
  'universal', 'digital', 'coop', 'cooperativa', 'mutualista', 'jep', 'jardin', 'azuayo', 'julio', 'del', 'los', 'las', 'para',
  'con', 'por', 'que', 'una', 'uno', 'mas', 'favor', 'porfa', 'gracias', 'hola', 'buenas', 'enviar', 'envio', 'recibe']);
const norm = x => String(x || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const palabras = x => norm(x).replace(/[^a-z]+/g, ' ').split(' ').filter(w => w.length >= 3 && !COMUNES.has(w));
const sinMontos = x => String(x || '')
  .replace(/\$[ \t]*[0-9]+(?:[.,][0-9]{1,2})?/g, ' ')
  .replace(/[0-9]+(?:[.,][0-9]{1,2})?[ \t]*(?:\$|usd|dolares|dolar|bs\b|ves\b|cop\b|pen\b)/gi, ' ');
const juntar = x => String(x || '').replace(/([0-9])[ .\-](?=[0-9])/g, '$1');
const numerosCliente = t => {
  const limpio = sinMontos(t);
  const crudos = limpio.match(/[0-9]{6,}/g) || [];
  const unidos = juntar(limpio).match(/[0-9]{6,}/g) || [];
  return [...new Set(crudos.concat(unidos))];
};                                                                            // cuenta, telefono, cedula
const gruposComprobante = t => (juntar(t).match(/[0-9]{4,}/g) || []);         // lo que se ve (puede venir con ****)
function coinciden(visto, delCliente){
  const k = Math.min(6, visto.length, delCliente.length);
  return k >= 4 && visto.slice(-k) === delCliente.slice(-k);
}
// 'si' = coincide, 'no' = se contradice, 'nose' = no hay como comparar
function evaluar(fila){
  const texto = String(cuentaDe(fila).texto || '');
  const nums = numerosCliente(texto);
  const grupos = gruposComprobante(leido.cuenta_destino).concat(gruposComprobante(leido.cedula_destino));
  const numeros = (grupos.length && nums.length) ? (grupos.some(g => nums.some(n => coinciden(g, n))) ? 'si' : 'no') : 'nose';
  const correoVisto = (norm(leido.correo_destino).match(/[^\s@]+@[^\s@]+\.[a-z]{2,}/) || [])[0];
  const correos = norm(texto).match(/[^\s@]+@[^\s@]+\.[a-z]{2,}/g) || [];
  const correo = (correoVisto && correos.length) ? (correos.indexOf(correoVisto) !== -1 ? 'si' : 'no') : 'nose';
  const bill = String(leido.billetera_destino || '').replace(/\s+/g, '').toLowerCase();
  const tokens = (texto.match(/[A-Za-z0-9]{20,}/g) || []).map(x => x.toLowerCase());
  const billetera = (bill.length >= 20 && tokens.length) ? (tokens.some(x => x.slice(-6) === bill.slice(-6)) ? 'si' : 'no') : 'nose';
  const pv = palabras(leido.titular_destino), pc = palabras(texto);
  const nombre = (pv.length && pc.length) ? (pv.some(w => pc.indexOf(w) !== -1) ? 'si' : 'no') : 'nose';
  const datos = [numeros, correo, billetera];
  // Los numeros, el correo o la billetera mandan; el nombre solo decide si no hay ninguno que comparar.
  const resultado = datos.indexOf('si') !== -1 ? 'si' : (datos.indexOf('no') !== -1 ? 'no' : nombre);
  return { resultado, numeros, correo, billetera, nombre };
}

// ---------- con que cuenta se compara ----------
// La publicacion citada es una cuenta (primer id de su fila) o la foto de la captura (va con la primera
// cuenta). Si es la foto, o la foto de la operadora coincide con OTRA cuenta del mismo deposito, se
// usa esa: es el mismo cliente, y asi se marca enviada la cuenta correcta.
const citada = filas.find(r => listaDe(r.id_msgs_grupo)[0] === ped.stanzaId) || null;
const pendientes = filas.filter(r => r.estado !== 'enviada' && r.estado !== 'cancelada');
const orden = [];
for (const r of [].concat(citada ? [citada] : [], pendientes, filas)) if (orden.indexOf(r) === -1) orden.push(r);
const evals = new Map(orden.map(r => [r, evaluar(r)]));
const sePuedeLeer = leido.es_comprobante !== false && Object.keys(leido).length > 0;

let elegida = null, cuadra = true, verificado = false, motivo = '';
const coincide = sePuedeLeer ? orden.find(r => evals.get(r).resultado === 'si') : null;
if (ped.forzar){
  elegida = coincide || citada || pendientes[0] || null;
  motivo = 'forzado desde el grupo';
} else if (coincide){
  elegida = coincide; verificado = true;
  const e = evals.get(coincide);
  motivo = 'coincide: ' + ['numeros', 'correo', 'billetera', 'nombre'].filter(k => e[k] === 'si').join(', ');
} else {
  const base = citada || pendientes[0] || filas[0] || null;
  const contradice = sePuedeLeer && (citada ? evals.get(citada).resultado === 'no'
                                            : (orden.length > 0 && orden.every(r => evals.get(r).resultado === 'no')));
  elegida = base;
  if (contradice){ cuadra = false; motivo = 'los datos del comprobante no son los de la cuenta'; }
  else motivo = sePuedeLeer ? 'no hay datos para comparar' : 'no se pudo leer (o no es un comprobante)';
}
// Foto SUELTA en un grupo de pais (22/12): puede ser de un pedido del mayor. Si no se comprobo que es de esta cuenta, no se manda.
const sinComprobar = cuadra && !verificado && !ped.forzar && !!ped.exigirVerificar;
if (sinComprobar){ cuadra = false; motivo = 'foto suelta en grupo de pais: ' + motivo; }

let aviso = '';
if (!cuadra){
  const vio = [leido.cuenta_destino && ('cuenta/tel ' + leido.cuenta_destino), leido.cedula_destino && ('cédula ' + leido.cedula_destino),
               leido.correo_destino, leido.billetera_destino, leido.titular_destino && ('titular ' + leido.titular_destino), leido.banco_destino]
              .filter(Boolean).join(' · ');
  const delCliente = String(cuentaDe(elegida).texto || '').split('\n').map(l => l.trim()).filter(Boolean).join(' · ');
  aviso = '⚠️ *Ojo: este comprobante NO cuadra con la cuenta de ' + (ped.nombre || 'el cliente') + '*\n\n'
    + 'El comprobante dice: ' + (vio || '(no se leyó bien)') + '\n'
    + 'La cuenta del cliente: ' + (delCliente || '(no la tengo)') + '\n\n'
    + 'NO se le mandó al cliente. Si te equivocaste de foto, responde la cuenta con la foto correcta. '
    + 'Si está bien así, responde a ESTE mensaje con la palabra *forzar* y se la mando.';
  if (sinComprobar) aviso = '⚠️ *No pude comprobar que esta foto sea de la cuenta de ' + (ped.nombre || 'el cliente') + '*\n\n'
    + 'NO se le mandó al cliente. Responde la cuenta con la foto en ese mismo mensaje. '
    + 'Si esta foto es la correcta, responde a ESTE mensaje con la palabra *forzar* y se la mando.';
}

return [{ json: { cuadra, verificado, motivo, filaId: elegida ? elegida.id : null,
                  idCuenta: (elegida && cuentaDe(elegida).id) || ped.idCuenta || '', leido, aviso } }];
'@
    }
    type = 'n8n-nodes-base.code'
    typeVersion = 2
    position = @(
      1120,
      -752
    )
    id = 'a1b2c3d4-0016-4e00-9a00-faseb0000016'
    name = 'Revisar Comprobante'
    onError = 'continueRegularOutput'
  },
  [ordered]@{
    parameters = [ordered]@{
      conditions = [ordered]@{
        boolean = @(
          ,[ordered]@{
            value2 = '={{true}}'
            value1 = '={{ $json.cuadra !== false }}'
          }
        )
      }
    }
    id = 'a1b2c3d4-0017-4e00-9a00-faseb0000017'
    name = '¿Cuadra el Comprobante?'
    type = 'n8n-nodes-base.if'
    typeVersion = 1
    position = @(
      1296,
      -752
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
      jsonBody = '={{ JSON.stringify({ number: $("Revisar Pedido").first().json.jidGrupo, text: $json.aviso, quoted: { key: { id: $("Revisar Pedido").first().json.idFoto } } }) }}'
      genericAuthType = 'httpHeaderAuth'
      authentication = 'genericCredentialType'
    }
    id = 'a1b2c3d4-0018-4e00-9a00-faseb0000018'
    name = 'Avisar Comprobante No Cuadra'
    type = 'n8n-nodes-base.httpRequest'
    typeVersion = 4
    position = @(
      1472,
      -592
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
      value = '={{ JSON.stringify({ jid: $(''Revisar Pedido'').first().json.jid, nombre: $(''Revisar Pedido'').first().json.nombre, idCuenta: $(''Revisar Pedido'').first().json.idCuenta, idCaptura: $(''Revisar Pedido'').first().json.idCaptura, publicacion: $(''Revisar Pedido'').first().json.stanzaId, idFotoOperadora: $(''Revisar Pedido'').first().json.idFoto }) }}'
      expire = $true
      ttl = 172800
      keyType = 'string'
      key = '={{ ''grupoMsg:'' + (($json.key && $json.key.id) || ($json.data && $json.data.key && $json.data.key.id) || ''nada'') }}'
      operation = 'set'
    }
    id = 'a1b2c3d4-0019-4e00-9a00-faseb0000019'
    name = 'Marcar Aviso No Cuadra'
    type = 'n8n-nodes-base.redis'
    typeVersion = 1
    position = @(
      1648,
      -592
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
      url = 'http://evolution-api:8080/message/sendMedia/BOT%20JK%20Kelvin'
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
      jsonBody = '={{ JSON.stringify(Object.assign({ number: $("Revisar Pedido").first().json.jid, mediatype: "image", mimetype: ($("Bajar Foto Operadora").first().json.mimetype || "image/jpeg"), media: $("Bajar Foto Operadora").first().json.base64 }, $("Revisar Comprobante").first().json.idCuenta ? { quoted: { key: { id: $("Revisar Comprobante").first().json.idCuenta } } } : {})) }}'
      genericAuthType = 'httpHeaderAuth'
      authentication = 'genericCredentialType'
    }
    id = 'd0e1f2a3-0000-4b00-9000-enviarcompr01'
    name = 'Enviar Comprobante al Cliente'
    type = 'n8n-nodes-base.httpRequest'
    typeVersion = 4
    position = @(
      700,
      -500
    )
    onError = 'continueRegularOutput'
    retryOnFail = $true
    maxTries = 3
    waitBetweenTries = 1500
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
      jsonBody = '={ "number": "{{ $("Revisar Pedido").first().json.jid }}", "sticker": "https://grupojk-cambios.github.io/grupojk-conversor/logos/sticker-pedido-pagado.webp" }'
      genericAuthType = 'httpHeaderAuth'
      authentication = 'genericCredentialType'
    }
    id = 'd0e1f2a3-0000-4b00-9000-stickpagado01'
    name = 'Sticker Pedido Pagado'
    type = 'n8n-nodes-base.httpRequest'
    typeVersion = 4
    position = @(
      860,
      -500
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
      jsonBody = '={{ JSON.stringify({ number: $("Revisar Pedido").first().json.jidGrupo, text: ("Enviado a " + $("Revisar Pedido").first().json.nombre + " OK"), quoted: { key: { id: $("Revisar Pedido").first().json.stanzaId } } }) }}'
      genericAuthType = 'httpHeaderAuth'
      authentication = 'genericCredentialType'
    }
    id = 'd0e1f2a3-0000-4b00-9000-confirmgrup01'
    name = 'Confirmar en el Grupo'
    type = 'n8n-nodes-base.httpRequest'
    typeVersion = 4
    position = @(
      1020,
      -500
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
      value = '1'
      expire = $true
      ttl = 172800
      keyType = 'string'
      key = '={{ $(''Revisar Pedido'').first().json.claveEntregado }}'
      operation = 'set'
    }
    id = 'd0e1f2a3-0000-4b00-9000-marcaentreg01'
    name = 'Redis Marcar Entregado'
    type = 'n8n-nodes-base.redis'
    typeVersion = 1
    position = @(
      1180,
      -500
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
      tableId = 'transacciones_detal_por_whatsapp'
      fieldsUi = [ordered]@{
        fieldValues = @(
          [ordered]@{
            fieldId = 'estado'
            fieldValue = 'enviada'
          },
          [ordered]@{
            fieldId = 'enviada_en'
            fieldValue = '={{ $now.toISO() }}'
          }
        )
      }
      filterString = '={{ ($(''Revisar Comprobante'').first().json.filaId ? ''id=eq.'' + $(''Revisar Comprobante'').first().json.filaId : ''id_msgs_grupo=cs.'' + JSON.stringify([ $(''Revisar Pedido'').first().json.stanzaId || ''sin-dato'' ])) + ''&estado=in.(en_proceso,en_espera)'' }}'
      resource = 'row'
      filterType = 'string'
      operation = 'update'
      dataToSend = 'defineBelow'
    }
    id = 'a1b2c3d4-0011-4e00-9a00-registro00011'
    name = 'Marcar Enviada en Supabase'
    type = 'n8n-nodes-base.supabase'
    typeVersion = 1
    position = @(
      1408,
      -752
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
      key = '={{ $json.claveGrupoMsg }}'
      propertyName = 'pedido'
      keyType = 'string'
      options = @{}
    }
    id = 'c9d0e1f2-0011-4a00-9c00-verificar011'
    name = 'Redis Leer Publicacion Verificar'
    type = 'n8n-nodes-base.redis'
    typeVersion = 1
    position = @(
      -1104,
      -1408
    )
    onError = 'continueRegularOutput'
    alwaysOutputData = $true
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
// La operadora cito la publicacion de una cuenta con "Verificar datos" (o "corregir dato"...). Si lo citado
// es una publicacion del bot (esta en Redis: esa es la autorizacion), se arma el mensaje para el cliente
// con los datos que hay que revisar. Si no, no pasa nada.
const base = $('Cuando lo Llama el Bot').first().json;
let p = null;
try {
  const crudo = $('Redis Leer Publicacion Verificar').first().json.pedido;
  if (crudo) p = (typeof crudo === 'string') ? JSON.parse(crudo) : crudo;
} catch(e){ p = null; }
if (!p || !p.jid) return [];
// Si citaron una correccion, la publicacion "de verdad" es la original (ahi esta la fila de Supabase).
const publicacion = String(p.publicacion || base.stanzaId || '');
// Lo publicado es "Nombre - $10" + renglon vacio + los datos (o "✏️ DATOS CORREGIDOS" + eso mismo).
const t = String(base.citadoTexto || '').replace(/^✏️ DATOS CORREGIDOS[^\n]*\n/, '');
const corte = t.indexOf('\n\n');
const cabecera = (corte === -1 ? '' : t.slice(0, corte)).trim();
const datos = (corte === -1 ? t : t.slice(corte + 2)).trim();
if (!datos) return [];
const nombre = String(p.nombre || 'el cliente');
const nota = String(base.nota || '').replace(/\s+/g, ' ').trim();
const mensaje = 'Disculpa 🙏 Nos indican: *' + nota + '*\n\n' + datos + '\n\nPor favor revisa estos datos, corrígelos y envíamelos en un *mensaje nuevo* (⚠️ *NO edites* el mensaje anterior).';
return [{ json: { jid: String(p.jid), nombre, publicacion, idCaptura: String(p.idCaptura || ''), cabecera: cabecera || nombre,
                  datos, nota, mensaje, idNota: String(base.idNota || ''), jidGrupo: String(base.jidGrupo || ''),
                  confirmacion: 'Listo, le pedí a ' + nombre + ' que verifique y corrija los datos ✅' } }];
'@
    }
    type = 'n8n-nodes-base.code'
    typeVersion = 2
    position = @(
      -928,
      -1408
    )
    id = 'c9d0e1f2-0012-4a00-9c00-verificar012'
    name = 'Preparar Corregir Datos'
  },
  [ordered]@{
    parameters = [ordered]@{
      operation = 'get'
      key = '={{ "op:" + $json.jid }}'
      propertyName = 'operacion'
      keyType = 'string'
      options = @{}
    }
    id = 'c9d0e1f2-0013-4a00-9c00-verificar013'
    name = 'Redis Leer Op Corregir'
    type = 'n8n-nodes-base.redis'
    typeVersion = 1
    position = @(
      -752,
      -1408
    )
    onError = 'continueRegularOutput'
    alwaysOutputData = $true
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
// Se anota en la operacion del cliente (op:<chat>) que la operadora pidio corregir esa cuenta. Cuando el
// cliente mande los datos corregidos, "Revisar Operacion" los vuelve a pasar a transferir (ver "corregir").
const v = $('Preparar Corregir Datos').first().json;
let op = {};
try {
  const raw = $('Redis Leer Op Corregir').first().json.operacion;
  if (raw) op = (typeof raw === 'string') ? JSON.parse(raw) : raw;
} catch(e){ op = {}; }
if (!op || typeof op !== 'object' || Array.isArray(op)) op = {};
op.corregir = { ts: Date.now(), publicacion: v.publicacion, nombre: v.nombre, cabecera: v.cabecera, idCaptura: v.idCaptura,
                nota: v.nota, datos: String(v.datos || '').slice(0, 1500),
                // 17/12: el grupo donde la operadora pidio verificar (transferir o el grupo del pais): ahi vuelve la correccion
                grupo: String(v.jidGrupo || '') };
return [{ json: Object.assign({}, v, { operacionNueva: JSON.stringify(op) }) }];
'@
    }
    type = 'n8n-nodes-base.code'
    typeVersion = 2
    position = @(
      -576,
      -1408
    )
    id = 'c9d0e1f2-0014-4a00-9c00-verificar014'
    name = 'Marcar Corregir Datos'
  },
  [ordered]@{
    parameters = [ordered]@{
      value = '={{ $json.operacionNueva }}'
      expire = $true
      ttl = 172800
      keyType = 'string'
      key = '={{ "op:" + $json.jid }}'
      operation = 'set'
    }
    id = 'c9d0e1f2-0015-4a00-9c00-verificar015'
    name = 'Redis Guardar Op Corregir'
    type = 'n8n-nodes-base.redis'
    typeVersion = 1
    position = @(
      -400,
      -1408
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
      instanceName = 'BOT JK Kelvin'
      messageText = '={{ $("Preparar Corregir Datos").first().json.mensaje }}'
      options_message = @{}
      resource = 'messages-api'
      remoteJid = '={{ $("Preparar Corregir Datos").first().json.jid }}'
    }
    id = 'c9d0e1f2-0016-4a00-9c00-verificar016'
    name = 'Pedir Corregir al Cliente'
    type = 'n8n-nodes-evolution-api.evolutionApi'
    typeVersion = 1
    position = @(
      -224,
      -1408
    )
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
      jsonBody = '={{ JSON.stringify({ number: $("Preparar Corregir Datos").first().json.jidGrupo, text: $("Preparar Corregir Datos").first().json.confirmacion, quoted: { key: { id: $("Preparar Corregir Datos").first().json.idNota } } }) }}'
      genericAuthType = 'httpHeaderAuth'
      authentication = 'genericCredentialType'
    }
    id = 'c9d0e1f2-0017-4a00-9c00-verificar017'
    name = 'Confirmar Verificar en Grupo'
    type = 'n8n-nodes-base.httpRequest'
    typeVersion = 4
    position = @(
      -48,
      -1408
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
  },
  [ordered]@{
    parameters = [ordered]@{
      operation = 'get'
      key = '={{ $json.claveEfectivo }}'
      propertyName = 'efectivoPend'
      keyType = 'string'
      options = @{}
    }
    id = 'ef230000-0001-4a00-9c00-efectivo0001'
    name = 'Redis Leer Efectivo Pendiente'
    type = 'n8n-nodes-base.redis'
    typeVersion = 1
    position = @(
      -1060,
      -1720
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
// Reaccion con emoji en TRANSFERIR Y DEPO JK a un aviso de "CONFIRMAR EFECTIVO EN LOCAL".
// Si la clave no existe en Redis (no era un aviso de efectivo o ya se atendio), no hace nada.
// ❌ (o ✖/❎/🚫/👎) -> rechazar porque no se ha recibido. Cualquier otro emoji -> aprobar y publicar.
const base = $('Cuando lo Llama el Bot').first().json || {};
let pend = null;
try {
  const crudo = $('Redis Leer Efectivo Pendiente').first().json.efectivoPend;
  if (crudo) pend = (typeof crudo === 'string') ? JSON.parse(crudo) : crudo;
} catch(e){ pend = null; }
if (!pend || !pend.jid) return [];

const emoji = String(base.emoji || '').trim();
if (!emoji) return [];
const esRechazo = /❌|✖|❎|🚫|👎/u.test(emoji);
const persona = String(pend.efectivoPersona || 'el equipo');
const nombre = String(pend.nombreMostrar || pend.nombre || 'Cliente');
const monto = (pend.montoComprobante !== null && pend.montoComprobante !== undefined) ? ('$' + pend.montoComprobante) : '';

if (esRechazo){
  return [{ json: {
    accionEfectivo: 'rechazar',
    claveEfectivo: String(base.claveEfectivo || ''),
    stanzaId: String(base.stanzaId || ''),
    jidGrupo: String(base.jidGrupo || '593961230380-1601657528@g.us'),
    jid: String(pend.jid),
    msgCliente: 'Disculpa 🙏 Nos indican que todavía no se ha recibido ese efectivo con ' + persona + '. Por favor verifícalo y avísanos.',
    msgGrupo: '❌ Cancelado: efectivo no recibido (' + nombre + (monto ? ' - ' + monto : '') + ' con ' + persona + ').'
  } }];
}

const publicar = Object.assign({}, pend, {
  modoPublicar: 'aprobar',
  aprobado: true,
  accionEfectivo: 'aprobar',
  claveEfectivo: String(base.claveEfectivo || ''),
  stanzaId: String(base.stanzaId || ''),
  jidGrupo: String(base.jidGrupo || '593961230380-1601657528@g.us'),
  msgCliente: 'Listo, confirmado ✅ Procesamos tu remesa enseguida.'
});
return [{ json: publicar }];
'@
    }
    id = 'ef230000-0002-4a00-9c00-efectivo0002'
    name = 'Evaluar Reaccion Efectivo'
    type = 'n8n-nodes-base.code'
    typeVersion = 2
    position = @(
      -820,
      -1720
    )
  },
  [ordered]@{
    parameters = [ordered]@{
      operation = 'delete'
      key = '={{ $json.claveEfectivo }}'
    }
    id = 'ef230000-0003-4a00-9c00-efectivo0003'
    name = 'Redis Borrar Efectivo Pendiente'
    type = 'n8n-nodes-base.redis'
    typeVersion = 1
    position = @(
      -580,
      -1720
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
      conditions = [ordered]@{
        options = [ordered]@{
          caseSensitive = $true
          leftValue = ''
          typeValidation = 'loose'
        }
        conditions = @(
          ,[ordered]@{
            id = 'ef-es-aprobar'
            leftValue = '={{ $("Evaluar Reaccion Efectivo").first().json.accionEfectivo }}'
            rightValue = 'aprobar'
            operator = [ordered]@{
              type = 'string'
              operation = 'equals'
            }
          }
        )
        combinator = 'and'
      }
      options = @{}
    }
    id = 'ef230000-0004-4a00-9c00-efectivo0004'
    name = 'Efectivo Aprobado?'
    type = 'n8n-nodes-base.if'
    typeVersion = 2
    position = @(
      -340,
      -1720
    )
  },
  [ordered]@{
    parameters = [ordered]@{
      jsCode = @'
return [{ json: $('Evaluar Reaccion Efectivo').first().json }];
'@
    }
    id = 'ef230000-0005-4a00-9c00-efectivo0005'
    name = 'Preparar Publicar Efectivo'
    type = 'n8n-nodes-base.code'
    typeVersion = 2
    position = @(
      -100,
      -1820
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
      jsonBody = '={{ JSON.stringify({ number: $("Evaluar Reaccion Efectivo").first().json.jid, text: $("Evaluar Reaccion Efectivo").first().json.msgCliente }) }}'
      genericAuthType = 'httpHeaderAuth'
      authentication = 'genericCredentialType'
    }
    id = 'ef230000-0006-4a00-9c00-efectivo0006'
    name = 'Avisar Efectivo Aprobado Cliente'
    type = 'n8n-nodes-base.httpRequest'
    typeVersion = 4
    position = @(
      140,
      -1900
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
  },
  [ordered]@{
    parameters = [ordered]@{
      source = 'database'
      workflowId = [ordered]@{
        __rl = $true
        value = 'EVe1KsFiKhZtv4zK'
        mode = 'id'
      }
      workflowInputs = [ordered]@{
        mappingMode = 'defineBelow'
        value = @{}
        matchingColumns = @()
        schema = @()
        attemptToConvertTypes = $false
        convertFieldsToString = $true
      }
      mode = 'once'
      options = [ordered]@{
        waitForSubWorkflow = $false
      }
    }
    id = 'ef230000-0007-4a00-9c00-efectivo0007'
    name = 'Publicar Efectivo Aprobado'
    type = 'n8n-nodes-base.executeWorkflow'
    typeVersion = 1.3
    position = @(
      140,
      -1740
    )
    onError = 'continueRegularOutput'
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
      jsonBody = '={{ JSON.stringify({ number: $("Evaluar Reaccion Efectivo").first().json.jid, text: $("Evaluar Reaccion Efectivo").first().json.msgCliente }) }}'
      genericAuthType = 'httpHeaderAuth'
      authentication = 'genericCredentialType'
    }
    id = 'ef230000-0008-4a00-9c00-efectivo0008'
    name = 'Avisar Efectivo Rechazado Cliente'
    type = 'n8n-nodes-base.httpRequest'
    typeVersion = 4
    position = @(
      -100,
      -1600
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
      jsonBody = '={{ JSON.stringify({ number: $("Evaluar Reaccion Efectivo").first().json.jidGrupo, text: $("Evaluar Reaccion Efectivo").first().json.msgGrupo, quoted: { key: { id: $("Evaluar Reaccion Efectivo").first().json.stanzaId } } }) }}'
      genericAuthType = 'httpHeaderAuth'
      authentication = 'genericCredentialType'
    }
    id = 'ef230000-0009-4a00-9c00-efectivo0009'
    name = 'Confirmar Efectivo Rechazado Grupo'
    type = 'n8n-nodes-base.httpRequest'
    typeVersion = 4
    position = @(
      140,
      -1600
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
)

$connections = [ordered]@{
  'Cuando lo Llama el Bot' = [ordered]@{
    main = @(
      ,@(
        ,[ordered]@{
          node = 'Router Operadoras'
          type = 'main'
          index = 0
        }
      )
    )
  }
  'Router Operadoras' = [ordered]@{
    main = @(
      @(
        ,[ordered]@{
          node = 'Redis Leer Publicacion'
          type = 'main'
          index = 0
        }
      ),
      @(
        ,[ordered]@{
          node = 'Redis Guardar Ultima Foto'
          type = 'main'
          index = 0
        }
      ),
      @(
        ,[ordered]@{
          node = 'Redis Leer Publicacion Verificar'
          type = 'main'
          index = 0
        }
      ),
      @(
        [ordered]@{
          node = 'Redis Leer Efectivo Pendiente'
          type = 'main'
          index = 0
        },
        [ordered]@{
          node = 'Redis Leer Foto Deposito'
          type = 'main'
          index = 0
        }
      )
    )
  }
  'Redis Leer Efectivo Pendiente' = [ordered]@{
    main = @(
      ,@(
        ,[ordered]@{
          node = 'Evaluar Reaccion Efectivo'
          type = 'main'
          index = 0
        }
      )
    )
  }
  'Evaluar Reaccion Efectivo' = [ordered]@{
    main = @(
      ,@(
        ,[ordered]@{
          node = 'Redis Borrar Efectivo Pendiente'
          type = 'main'
          index = 0
        }
      )
    )
  }
  'Redis Borrar Efectivo Pendiente' = [ordered]@{
    main = @(
      ,@(
        ,[ordered]@{
          node = 'Efectivo Aprobado?'
          type = 'main'
          index = 0
        }
      )
    )
  }
  'Efectivo Aprobado?' = [ordered]@{
    main = @(
      @(
        ,[ordered]@{
          node = 'Preparar Publicar Efectivo'
          type = 'main'
          index = 0
        }
      ),
      @(
        ,[ordered]@{
          node = 'Avisar Efectivo Rechazado Cliente'
          type = 'main'
          index = 0
        }
      )
    )
  }
  'Preparar Publicar Efectivo' = [ordered]@{
    main = @(
      ,@(
        [ordered]@{
          node = 'Avisar Efectivo Aprobado Cliente'
          type = 'main'
          index = 0
        },
        [ordered]@{
          node = 'Publicar Efectivo Aprobado'
          type = 'main'
          index = 0
        }
      )
    )
  }
  'Avisar Efectivo Rechazado Cliente' = [ordered]@{
    main = @(
      ,@(
        ,[ordered]@{
          node = 'Confirmar Efectivo Rechazado Grupo'
          type = 'main'
          index = 0
        }
      )
    )
  }
  'Redis Leer Publicacion' = [ordered]@{
    main = @(
      ,@(
        ,[ordered]@{
          node = 'Redis Leer Entregado'
          type = 'main'
          index = 0
        }
      )
    )
  }
  'Redis Leer Entregado' = [ordered]@{
    main = @(
      ,@(
        ,[ordered]@{
          node = 'Redis Leer Ultima Foto'
          type = 'main'
          index = 0
        }
      )
    )
  }
  'Redis Leer Ultima Foto' = [ordered]@{
    main = @(
      ,@(
        ,[ordered]@{
          node = 'Revisar Pedido'
          type = 'main'
          index = 0
        }
      )
    )
  }
  'Revisar Pedido' = [ordered]@{
    main = @(
      ,@(
        ,[ordered]@{
          node = 'Ya Se Entrego?'
          type = 'main'
          index = 0
        }
      )
    )
  }
  'Ya Se Entrego?' = [ordered]@{
    main = @(
      @(
        ,[ordered]@{
          node = 'Avisar Repetido'
          type = 'main'
          index = 0
        }
      ),
      @(
        ,[ordered]@{
          node = 'Bajar Foto Operadora'
          type = 'main'
          index = 0
        }
      )
    )
  }
  'Bajar Foto Operadora' = [ordered]@{
    main = @(
      ,@(
        ,[ordered]@{
          node = 'Foto Operadora a Binario'
          type = 'main'
          index = 0
        }
      )
    )
  }
  'Foto Operadora a Binario' = [ordered]@{
    main = @(
      ,@(
        ,[ordered]@{
          node = 'Leer Comprobante Operadora'
          type = 'main'
          index = 0
        }
      )
    )
  }
  'Leer Comprobante Operadora' = [ordered]@{
    main = @(
      ,@(
        ,[ordered]@{
          node = 'Leer Cuentas de la Operacion'
          type = 'main'
          index = 0
        }
      )
    )
  }
  'Leer Cuentas de la Operacion' = [ordered]@{
    main = @(
      ,@(
        ,[ordered]@{
          node = 'Revisar Comprobante'
          type = 'main'
          index = 0
        }
      )
    )
  }
  'Revisar Comprobante' = [ordered]@{
    main = @(
      ,@(
        ,[ordered]@{
          node = '¿Cuadra el Comprobante?'
          type = 'main'
          index = 0
        }
      )
    )
  }
  '¿Cuadra el Comprobante?' = [ordered]@{
    main = @(
      @(
        ,[ordered]@{
          node = 'Enviar Comprobante al Cliente'
          type = 'main'
          index = 0
        }
      ),
      @(
        ,[ordered]@{
          node = 'Avisar Comprobante No Cuadra'
          type = 'main'
          index = 0
        }
      )
    )
  }
  'Avisar Comprobante No Cuadra' = [ordered]@{
    main = @(
      ,@(
        ,[ordered]@{
          node = 'Marcar Aviso No Cuadra'
          type = 'main'
          index = 0
        }
      )
    )
  }
  'Enviar Comprobante al Cliente' = [ordered]@{
    main = @(
      ,@(
        ,[ordered]@{
          node = 'Fallo la Cita?'
          type = 'main'
          index = 0
        }
      )
    )
  }
  'Fallo la Cita?' = [ordered]@{
    main = @(
      @(
        ,[ordered]@{
          node = 'Enviar Comprobante sin Cita'
          type = 'main'
          index = 0
        }
      ),
      @(
        ,[ordered]@{
          node = 'Sticker Pedido Pagado'
          type = 'main'
          index = 0
        }
      )
    )
  }
  'Enviar Comprobante sin Cita' = [ordered]@{
    main = @(
      ,@(
        ,[ordered]@{
          node = 'Sticker Pedido Pagado'
          type = 'main'
          index = 0
        }
      )
    )
  }
  'Sticker Pedido Pagado' = [ordered]@{
    main = @(
      ,@(
        ,[ordered]@{
          node = 'Confirmar en el Grupo'
          type = 'main'
          index = 0
        }
      )
    )
  }
  'Confirmar en el Grupo' = [ordered]@{
    main = @(
      ,@(
        ,[ordered]@{
          node = 'Fallo la Cita del Grupo?'
          type = 'main'
          index = 0
        }
      )
    )
  }
  'Fallo la Cita del Grupo?' = [ordered]@{
    main = @(
      @(
        ,[ordered]@{
          node = 'Confirmar sin Cita'
          type = 'main'
          index = 0
        }
      ),
      @(
        ,[ordered]@{
          node = 'Redis Marcar Entregado'
          type = 'main'
          index = 0
        }
      )
    )
  }
  'Confirmar sin Cita' = [ordered]@{
    main = @(
      ,@(
        ,[ordered]@{
          node = 'Redis Marcar Entregado'
          type = 'main'
          index = 0
        }
      )
    )
  }
  'Redis Leer Publicacion Verificar' = [ordered]@{
    main = @(
      ,@(
        ,[ordered]@{
          node = 'Preparar Corregir Datos'
          type = 'main'
          index = 0
        }
      )
    )
  }
  'Preparar Corregir Datos' = [ordered]@{
    main = @(
      ,@(
        ,[ordered]@{
          node = 'Redis Leer Op Corregir'
          type = 'main'
          index = 0
        }
      )
    )
  }
  'Redis Leer Op Corregir' = [ordered]@{
    main = @(
      ,@(
        ,[ordered]@{
          node = 'Marcar Corregir Datos'
          type = 'main'
          index = 0
        }
      )
    )
  }
  'Marcar Corregir Datos' = [ordered]@{
    main = @(
      ,@(
        ,[ordered]@{
          node = 'Redis Guardar Op Corregir'
          type = 'main'
          index = 0
        }
      )
    )
  }
  'Redis Guardar Op Corregir' = [ordered]@{
    main = @(
      ,@(
        ,[ordered]@{
          node = 'Pedir Corregir al Cliente'
          type = 'main'
          index = 0
        }
      )
    )
  }
  'Pedir Corregir al Cliente' = [ordered]@{
    main = @(
      ,@(
        ,[ordered]@{
          node = 'Confirmar Verificar en Grupo'
          type = 'main'
          index = 0
        }
      )
    )
  }
  'Redis Marcar Entregado' = [ordered]@{
    main = @(
      ,@(
        ,[ordered]@{
          node = 'Marcar Enviada en Supabase'
          type = 'main'
          index = 0
        }
      )
    )
  }
}

# ===== ¿CAYO EL DEPOSITO? (28/12, Kelvin) =====
# La operadora reacciona a la foto del deposito en TRANSFERIR Y DEPO JK (el bot principal ya pasa todas las reacciones de ese grupo por la
# salida 'efectivo') y al cliente se le marca ESE comprobante en su chat. grupoMsg:<foto> dice de que cliente y que comprobante es (idFoto).
$evalDepositoCode = @'
// Cualquier emoji = si cayo (cada operadora usa el suyo). Solo la X = no cayo. Al cliente siempre le sale lo mismo: ✅ o ❌.
// Reaccionar a la CUENTA (no trae idFoto) o a otro mensaje no hace nada.
const base = $('Cuando lo Llama el Bot').first().json || {};
const leer = (n, campo) => { try { const v = ($(n).first().json || {})[campo]; return v ? (typeof v === 'string' ? JSON.parse(v) : v) : null; } catch(e){ return null; } };
const foto = leer('Redis Leer Foto Deposito', 'fotoDep');
const emoji = String(base.emoji || '').trim();
if (!foto || !foto.jid || !foto.idFoto || !emoji) return [];
const estado = /[❌✖❎]/u.test(emoji) ? 'no' : 'si';
const antes = leer('Redis Leer Marca Deposito', 'marcaDep');
if (antes && antes.estado === estado) return [];            // otra operadora ya marco lo mismo: el cliente no recibe el aviso dos veces
const ts = Date.now();
return [{ json: { clave: 'depMarca:' + base.stanzaId, estado, ts, marca: JSON.stringify({ estado, ts }),
                  reaccion: { key: { remoteJid: String(foto.jid), fromMe: false, id: String(foto.idFoto) }, reaction: estado === 'no' ? '❌' : '✅' },
                  aviso: { number: String(foto.jid), text: 'Este depósito no nos ha caído 🙏 Por favor verifícalo y nos avisas.', quoted: { key: { id: String(foto.idFoto) } } } } }];
'@
$vigenteDepositoCode = @'
// Pasaron 20 segundos: si en ese rato la operadora cambio el emoji, vale el ultimo y esta marca se descarta.
const e = $('Evaluar Marca Deposito').first().json;
let m = null;
try { const v = ($input.first().json || {}).marcaDep; m = typeof v === 'string' ? JSON.parse(v) : v; } catch(x){ m = null; }
return (m && m.ts === e.ts) ? [{ json: e }] : [];
'@
$noCayoCode = @'
// Solo si NO cayo se le escribe; si cayo basta el ✅.
const e = $('Evaluar Marca Deposito').first().json;
return e.estado === 'no' ? [{ json: e.aviso }] : [];
'@
$credRedisDep = [ordered]@{ redis = [ordered]@{ id = 'SKkvpS5A65SOcmJs'; name = 'Redis memoria para Cambios JK' } }
$credEvoDep = [ordered]@{ httpHeaderAuth = [ordered]@{ id = '70cMtifwmTdIqY1l'; name = 'Evolution apikey Kelvin 0380' } }
$evoDep = { param($ruta, $cuerpo) [ordered]@{ method = 'POST'; url = 'http://evolution-api:8080/message/' + $ruta + '/BOT%20JK%20Kelvin'; authentication = 'genericCredentialType'; genericAuthType = 'httpHeaderAuth'
  sendHeaders = $true; headerParameters = [ordered]@{ parameters = @( ,[ordered]@{ name = 'Content-Type'; value = 'application/json' } ) }; sendBody = $true; specifyBody = 'json'; jsonBody = $cuerpo; options = @{} } }
$nodes += @(
  [ordered]@{
    parameters = [ordered]@{ operation = 'get'; key = "={{ 'grupoMsg:' + `$json.stanzaId }}"; propertyName = 'fotoDep'; keyType = 'string'; options = @{} }
    id = 'de280000-0001-4a00-9c00-deposito0001'; name = 'Redis Leer Foto Deposito'; type = 'n8n-nodes-base.redis'; typeVersion = 1; position = @(-1060, -2060)
    onError = 'continueRegularOutput'; alwaysOutputData = $true; credentials = $credRedisDep
  },
  [ordered]@{
    parameters = [ordered]@{ operation = 'get'; key = "={{ 'depMarca:' + `$('Cuando lo Llama el Bot').first().json.stanzaId }}"; propertyName = 'marcaDep'; keyType = 'string'; options = @{} }
    id = 'de280000-0002-4a00-9c00-deposito0002'; name = 'Redis Leer Marca Deposito'; type = 'n8n-nodes-base.redis'; typeVersion = 1; position = @(-820, -2060)
    onError = 'continueRegularOutput'; alwaysOutputData = $true; credentials = $credRedisDep
  },
  [ordered]@{
    parameters = [ordered]@{ jsCode = $evalDepositoCode }
    id = 'de280000-0003-4a00-9c00-deposito0003'; name = 'Evaluar Marca Deposito'; type = 'n8n-nodes-base.code'; typeVersion = 2; position = @(-580, -2060)
  },
  [ordered]@{
    parameters = [ordered]@{ operation = 'set'; key = '={{ $json.clave }}'; value = '={{ $json.marca }}'; keyType = 'string'; expire = $true; ttl = 172800 }
    id = 'de280000-0004-4a00-9c00-deposito0004'; name = 'Redis Guardar Marca Deposito'; type = 'n8n-nodes-base.redis'; typeVersion = 1; position = @(-340, -2060)
    onError = 'continueRegularOutput'; credentials = $credRedisDep
  },
  [ordered]@{
    parameters = [ordered]@{ amount = 20; unit = 'seconds' }
    id = 'de280000-0005-4a00-9c00-deposito0005'; name = 'Esperar 20s por si Corrige'; type = 'n8n-nodes-base.wait'; typeVersion = 1.1; position = @(-100, -2060)
    webhookId = 'de280000-0005-4a00-9c00-deposito0005'
  },
  [ordered]@{
    parameters = [ordered]@{ operation = 'get'; key = "={{ `$('Evaluar Marca Deposito').first().json.clave }}"; propertyName = 'marcaDep'; keyType = 'string'; options = @{} }
    id = 'de280000-0006-4a00-9c00-deposito0006'; name = 'Redis Releer Marca Deposito'; type = 'n8n-nodes-base.redis'; typeVersion = 1; position = @(140, -2060)
    onError = 'continueRegularOutput'; alwaysOutputData = $true; credentials = $credRedisDep
  },
  [ordered]@{
    parameters = [ordered]@{ jsCode = $vigenteDepositoCode }
    id = 'de280000-0007-4a00-9c00-deposito0007'; name = 'Marca Deposito Vigente'; type = 'n8n-nodes-base.code'; typeVersion = 2; position = @(380, -2060)
  },
  [ordered]@{
    parameters = (& $evoDep 'sendReaction' '={{ JSON.stringify($json.reaccion) }}')
    id = 'de280000-0008-4a00-9c00-deposito0008'; name = 'Marcar Comprobante del Cliente'; type = 'n8n-nodes-base.httpRequest'; typeVersion = 4; position = @(620, -2060)
    onError = 'continueRegularOutput'; retryOnFail = $true; maxTries = 2; waitBetweenTries = 1000; alwaysOutputData = $true; credentials = $credEvoDep
  },
  [ordered]@{
    parameters = [ordered]@{ jsCode = $noCayoCode }
    id = 'de280000-0009-4a00-9c00-deposito0009'; name = 'Solo si No Cayo'; type = 'n8n-nodes-base.code'; typeVersion = 2; position = @(860, -2060)
  },
  [ordered]@{
    parameters = (& $evoDep 'sendText' '={{ JSON.stringify($json) }}')
    id = 'de280000-0010-4a00-9c00-deposito0010'; name = 'Avisar Deposito No Cayo'; type = 'n8n-nodes-base.httpRequest'; typeVersion = 4; position = @(1100, -2060)
    onError = 'continueRegularOutput'; retryOnFail = $true; maxTries = 2; waitBetweenTries = 1000; credentials = $credEvoDep
  }
)
$cadenaDep = @('Redis Leer Foto Deposito', 'Redis Leer Marca Deposito', 'Evaluar Marca Deposito', 'Redis Guardar Marca Deposito', 'Esperar 20s por si Corrige',
  'Redis Releer Marca Deposito', 'Marca Deposito Vigente', 'Marcar Comprobante del Cliente', 'Solo si No Cayo', 'Avisar Deposito No Cayo')
for ($i = 0; $i -lt $cadenaDep.Count - 1; $i++) { $connections[$cadenaDep[$i]] = [ordered]@{ main = @( ,@( [ordered]@{ node = $cadenaDep[$i + 1]; type = 'main'; index = 0 } ) ) } }

# ===== LA CUENTA QUE CAROLINA VERIFICA PASA A VENTAS MAYOR (28/12, Kelvin; reglas en cuenta_ventas_mayor.js) =====
# La cuenta la anoto "Atencion al Cliente e IA" (cuentaVentas:<id del mensaje>). Espera 20 segundos por si corrige el emoji (vale el ultimo),
# y la marca de enviada es un INCR: aunque lleguen dos emojis a la vez, al grupo sale una sola vez por cuenta y dia. El envio al grupo NO se
# reintenta solo (saldria doble si WhatsApp tarda en contestar): si falla, se le dice y se libera la marca.
$cuentaVentasJs = [System.IO.File]::ReadAllText((Join-Path $PSScriptRoot 'cuenta_ventas_mayor.js'), [System.Text.Encoding]::UTF8).TrimStart([char]0xFEFF).TrimEnd()
$evalCvCode = $cuentaVentasJs + @'

const base = $('Cuando lo Llama el Bot').first().json || {};
const leer = (n, campo) => { try { const v = ($(n).first().json || {})[campo]; return v ? (typeof v === 'string' ? JSON.parse(v) : v) : null; } catch(e){ return null; } };
if (base.pide){                                             // (29/12) no fue un emoji: escribio "usemos la de ayer"
  const idP = String(base.idReaccion || '') + '-' + Date.now();
  return [{ json: { clave: 'cuentaVentasMarca:pide-' + base.idReaccion, marca: JSON.stringify({ que: 'pide', id: idP }), id: idP, que: 'pide', pide: base.pide, cta: { dia: hoyEcJK(), num: '', texto: '' }, jid: base.jid, quien: base.quien,
                    claveEnviada: 'cuentaVentasEnviada:' + hoyEcJK() + ':pide' } }];
}
const cta = leer('Redis Leer Cuenta Verificar', 'cuentaV');
if (!cta || !cta.texto) return [];                          // el emoji fue a otro mensaje del bot
const emoji = String(base.emoji || '').trim();
const que = !emoji ? 'quito' : esXJK(emoji) ? 'no' : 'si';
const antes = leer('Redis Leer Marca Cuenta', 'marcaV');
if (que === 'no' && antes && antes.que === 'no') return [];   // la misma X otra vez: no se repite el aviso
const marca = { que, id: String(base.idReaccion || '') + '-' + Date.now() };
return [{ json: { clave: 'cuentaVentasMarca:' + base.stanzaId, marca: JSON.stringify(marca), id: marca.id, que, cta, jid: base.jid, quien: base.quien,
                  claveEnviada: 'cuentaVentasEnviada:' + cta.dia + ':' + cta.num } }];
'@
# --- la X pasa a la cuenta que sigue (28/12, cuenta_siguiente_jk.js): el lector del CSV y el reparto salen del bot del detal, copiados tal cual ---
function Leer-JsCv($rel){ return ([System.IO.File]::ReadAllText((Join-Path $PSScriptRoot $rel), [System.Text.Encoding]::UTF8)).TrimStart([char]0xFEFF).Replace("`r`n", "`n").TrimEnd() }
$iaCv = Leer-JsCv 'build_ia_atencion.ps1'
function Cortar-Cv($ini, $fin, $extra){
  $a = $iaCv.IndexOf($ini); if($a -lt 0){ throw "No encontre '$ini' en build_ia_atencion.ps1" }
  $b = $iaCv.IndexOf($fin, $a); if($b -lt 0){ throw "No encontre el final de '$ini' en build_ia_atencion.ps1" }
  return $iaCv.Substring($a, $b + $extra - $a)
}
$bloqueCv = Cortar-Cv '// ===== CUENTAS con ROTACION DIARIA' '// ===== PERFIL DEL CLIENTE' 0
. (Join-Path $PSScriptRoot 'cierres_jk.ps1')
$bloqueCv = $bloqueCv.Replace('__CIERRES_JK__', $cierresJs)
$eligeCv = 'cuentas.push(arr[idx]);'
if(([regex]::Matches($bloqueCv, [regex]::Escape($eligeCv))).Count -ne 1 -or $bloqueCv -match '__[A-Z_]+__'){ throw 'El bloque de cuentas del detal cambio: revisa build_operadoras.ps1' }
$bloqueCv = $bloqueCv.Replace($eligeCv, $eligeCv + ' gruposHoy[k] = { lista: arr, idx };')
$siguienteJs = (Leer-JsCv 'disponibilidad_jk.js') + "`n" + (Leer-JsCv 'cuenta_hoy_jk.js') + "`n" + (Leer-JsCv 'turno_cuentas_jk.js') + "`n" + (Leer-JsCv 'cuenta_siguiente_jk.js').Replace("`n__PARSE_CSV__", "`n" + (Cortar-Cv 'function parseCSV(text){' "`n}`n" 3)).Replace("`n__BLOQUE_CUENTAS__", "`n" + $bloqueCv)
if($siguienteJs -match '(?m)^__[A-Z_]+__'){ throw 'Quedo un marcador sin reemplazar en la cuenta siguiente.' }
. (Join-Path $PSScriptRoot 'horario_jk.ps1')
$decidirCvCode = $cuentaVentasJs + "`n" + $horarioJs + "`n" + $siguienteJs + @'

// Pasaron 20 segundos: solo sigue el ULTIMO emoji.
const e = $('Evaluar Cuenta Verificada').first().json;
let m = null;
try { const v = ($('Redis Releer Marca Cuenta').first().json || {}).marcaV; m = typeof v === 'string' ? JSON.parse(v) : v; } catch(x){ m = null; }
if (!m || m.id !== e.id || e.que === 'quito') return [];
let salio = false;
try { salio = Number(($('Redis Leer Cuenta Enviada').first().json || {}).enviadaV || 0) > 0; } catch(x){}
const AVISOS = '120363413942097019@g.us';
const di = (...pares) => pares.filter(Boolean).map(([number, text]) => ({ json: { pasar: false, cambiar: false, number, text } }));
// La hoja y lo dicho hoy, recien leidos: cual es la cuenta de hoy AHORA (pudo cambiar con otra X o con "hoy pasa la...").
let csv = '', mon = { error: 'sin leer' }, tur = { error: 'sin leer' }, usadaAyer = '';
try { tur = $('Redis Leer Turno Cuentas').first().json || {}; } catch(x){}
try { usadaAyer = $('Redis Leer Cuenta de Ayer').first().json.usada; } catch(x){}
const turno = tur.error ? null : tur.turno;   // si Redis falla: el turno normal, y no se escribe encima
const anotaT = (id, corr) => tur.error ? {} : { guardarTurno: anotaTurnoJK(tur.turno, Date.now(), id, corr) };
try { csv = String(($('Consultar Cuentas').first().json || {}).data || ''); } catch(x){}
try { mon = $('Redis Leer Monedas').first().json || {}; } catch(x){}
const h = cuentasDelMayorJK(csv, mon.error ? null : mon.monedas, turno), sePuede = h.ok && !mon.error;
const es = c => !!c && cualCuentaJK(c.Datos) === e.cta.num;
const vigente = h.ecuador ? 'La de hoy es ' + nombreCuentaJK(h.ecuador) + '. Si la necesitas, pídemela 🙏' : 'Ahorita no hay cuenta de Ecuador del mayor para hoy en la hoja.';
// Dia cerrado (29/12, cuenta_ventas_mayor.js): ni sale ni se cambia, salvo la que Kelvin puso hoy. Kelvin, en ese chat, si puede escribir cual va.
const horCv = horarioDe(Date.now());
if (horCv.noLabora && !(e.que === 'pide' && e.quien === 'Kelvin') && !(h.ecuador && dichasHoyJK(mon.error ? null : mon.monedas, [h.ecuador]).length))
  return di([e.jid, diceCerradoJK(horCv.cuandoAbre, e.que === 'si' ? 'no pasé esa cuenta a VENTAS MAYOR' : 'no cambié la cuenta')]);
if (e.que === 'pide'){
  if (!sePuede) return di([e.jid, 'No pude cambiar la cuenta. Escríbemelo otra vez en un minuto 🙏']);
  const c = cuentaPedidaJK(csv, mon.monedas, turno, usadaAyer, e.pide, Date.now());
  if (!c.cambia) return di([e.jid, c.dice], c.avisa && [AVISOS, 'ℹ️ ' + e.quien + ' ' + c.avisa]);
  return [{ json: Object.assign({ pasar: false, cambiar: true, guardar: c.guardar, texto: c.texto, num: c.num, claveCambio: 'cuentaVentasCambio:' + e.cta.dia + ':pide-' + c.num,
    olvidar: 'cuentaVentasEnviada:' + e.cta.dia + ':' + c.num, decir: e.pide.ayer ? 'Listo, hoy usamos la de ayer 👇' : 'Listo, hoy usamos esta 👇',
    aviso: '🔁 ' + e.quien + ' pidió usar ' + (e.pide.ayer ? 'la cuenta de ayer' : 'esta cuenta') + '. La de hoy ahora es:\n' + c.nombre + (c.vieja ? '\n\nAntes era:\n' + c.vieja : '') + '\n\nLos clientes del mayor ya reciben la nueva.'
      + (c.repite ? ' Mañana sigue el orden, con la que tocaba hoy.' : '') + '\nSi la de antes ya había salido a VENTAS MAYOR, hay que avisar allá.' }, anotaT(c.id, c.corr)) }];
}
if (e.que === 'no'){
  const iguales = h.cuentas.concat(h.todas).filter(es);
  // la del detal y las de otros paises no rotan aqui: solo se avisa, como siempre
  if (e.cta.estado === 'detal' || (iguales.length && !iguales.some(h.esEcuador))) return di([AVISOS, salio
    ? '⚠️ ' + e.quien + ' le puso ❌ a esta cuenta, pero ya había salido a VENTAS MAYOR. Si está mala, hay que avisar allá:\n\n' + e.cta.texto
    : '❌ ' + e.quien + ' marcó que esta cuenta no va. No la pasé a VENTAS MAYOR:\n\n' + e.cta.texto]);
  const ojo = salio ? '\n\n⚠️ Ojo: la que no sirve ya había salido a VENTAS MAYOR. Yo no borro nada: hay que avisar allá.' : '';
  if (!sePuede) return di([e.jid, 'No pude buscar la cuenta que sigue. Espera un minuto, quítale la ❌ y pónsela otra vez 🙏'],
    [AVISOS, '⚠️ ' + e.quien + ' marcó que esta cuenta no sirve, pero no pude cambiarla: los clientes del mayor la siguen recibiendo. Para cambiarla escribe *hoy pasa la…* en el grupo de órdenes.' + ojo + '\n\n' + e.cta.texto]);
  // (29/12) puso la X y ademas escribio "usemos la de ayer": gana lo escrito, no se le dice nada mas
  const pedida = (((monedasDeHoyCrudo(mon.monedas) || {}).cuentas || {}).ecuador || {}).pedida;
  if (!salio && e.cta.dia === hoyEcJK() && !es(h.ecuador) && pedida && Date.now() - pedida < 180000) return [];
  if (e.cta.dia !== hoyEcJK() || !es(h.ecuador)) return di([e.jid, 'Esa ya no es la cuenta de hoy. ' + vigente],
    salio && e.cta.dia === hoyEcJK() && [AVISOS, '⚠️ ' + e.quien + ' le puso ❌ a una cuenta que ya no es la de hoy, pero que ya había salido a VENTAS MAYOR. Hay que avisar allá:\n\n' + e.cta.texto]);
  const sig = siguienteCuentaJK(csv, mon.monedas, e.cta.num, turno), vieja = nombreCuentaJK(h.ecuador);
  if (!sig) return di([e.jid, 'Esa era la única cuenta disponible para hoy, no tengo otra que pasarte. Ya avisé en el grupo 🙏'],
    [AVISOS, '⚠️ ' + e.quien + ' marcó que esta cuenta no sirve, y no hay otra de Ecuador del mayor para hoy en la hoja:\n' + vieja + '\n\nLos clientes del mayor la siguen recibiendo. Pon otra en SI, o escribe *hoy pasa la…* en el grupo de órdenes.' + ojo]);
  return [{ json: Object.assign({ pasar: false, cambiar: true, guardar: sig.guardar, texto: sig.texto, num: sig.num, claveCambio: 'cuentaVentasCambio:' + e.cta.dia + ':' + e.cta.num,
    aviso: '❌ ' + e.quien + ' marcó que esta cuenta no sirve:\n' + vieja + '\n\n✅ La de hoy ahora es:\n' + sig.nombre + '\n\nLos clientes del mayor ya reciben la nueva.'
      + (sig.vuelta ? '\n\n🔄 Con esta ya se dio la vuelta completa: todas las cuentas de hoy tuvieron ❌ y volví a empezar.' : '') + ojo }, anotaT(sig.id, sig.corr)) }];
}
if (salio) return [];
if (e.cta.dia !== hoyEcJK()) return di([e.jid, 'Esa cuenta es de otro día, no la pasé a VENTAS MAYOR. Pídeme la de hoy 🙏']);
if (e.cta.estado === 'detal') return di([e.jid, 'Esa es la cuenta del detal, no la pasé a VENTAS MAYOR. Escribe *modo mayor* y pídeme la cuenta otra vez 🙏']);
if (e.cta.estado !== 'vale') return di([e.jid, 'Esa no es la cuenta que toca hoy, no la pasé a VENTAS MAYOR. Pídemela otra vez 🙏']);
// Una cuenta descartada con la X (o cambiada por el equipo) ya no se pasa. Si no se pudo leer la hoja, solo se frena la que tuvo X.
if (sePuede ? !h.cuentas.some(es) : descartadasHoyJK(mon.monedas).indexOf(e.cta.num) !== -1) return di([e.jid, 'Esa ya no es la cuenta de hoy, no la pasé a VENTAS MAYOR. ' + (sePuede ? vigente : 'Pídeme la de hoy 🙏')]);
return [{ json: { pasar: true, cambiar: false, claveEnviada: e.claveEnviada } }];
'@
$soloUnCambioCode = @'
// Si le ponen la X a dos copias de la misma cuenta a la vez, solo la primera la cambia (el candado dura 30 segundos).
// Si Redis fallo, sigue: mas adelante se comprueba si de verdad quedo guardada.
const d = $('Decidir Cuenta Verificada').first().json;
return Number(($input.first().json || {})[d.claveCambio]) > 1 ? [] : [{ json: d }];
'@
$sinCambiarCode = @'
const e = $('Evaluar Cuenta Verificada').first().json;
if (e.que === 'pide') return [
  { json: { number: e.jid, text: 'No pude cambiar la cuenta. Escríbemelo otra vez en un minuto 🙏' } },
  { json: { number: '120363413942097019@g.us', text: '⚠️ ' + e.quien + ' pidió cambiar la cuenta de hoy del mayor, pero no pude: los clientes siguen recibiendo la de antes. Para cambiarla escribe *hoy pasa la…* en el grupo de órdenes.' } }
];
return [
  { json: { number: e.jid, text: 'No pude cambiar la cuenta. Espera un minuto, quítale la ❌ y pónsela otra vez 🙏' } },
  { json: { number: '120363413942097019@g.us', text: '⚠️ ' + e.quien + ' marcó que esta cuenta no sirve, pero no pude cambiarla: los clientes del mayor la siguen recibiendo. Para cambiarla escribe *hoy pasa la…* en el grupo de órdenes.\n\n' + e.cta.texto } }
];
'@
$revisarSigCode = @'
// Se anota la cuenta nueva con el id de su mensaje: asi un emoji la manda a VENTAS MAYOR y otra X pasa a la siguiente.
const e = $('Evaluar Cuenta Verificada').first().json, d = $('Decidir Cuenta Verificada').first().json, r = ($input.first() || {}).json || {};
const id = r.error ? '' : String((r.key || (r.data || {}).key || {}).id || '');
return [{ json: { ok: !!id, clave: 'cuentaVentas:' + id, valor: JSON.stringify({ texto: d.texto, estado: 'vale', dia: e.cta.dia, num: d.num }), number: '120363413942097019@g.us',
  text: d.aviso + (id ? '\n\nYa se la pasé a Carolina para que la verifique.' : '\n\n⚠️ No pude confirmar que le llegó a Carolina: que me pida la cuenta otra vez.') } }];
'@
$primeraCvCode = @'
// INCR devuelve { "<clave>": <valor> }: solo la PRIMERA vez se manda. Si Redis fallo, no se manda y se le dice.
const e = $('Evaluar Cuenta Verificada').first().json;
const veces = Number(($input.first().json || {})[e.claveEnviada]);
if (veces > 1) return [];
return [{ json: { listo: veces === 1, number: '120363291497664389@g.us', text: e.cta.texto } }];
'@
$revisarCvCode = @'
const e = $('Evaluar Cuenta Verificada').first().json, r = ($input.first() || {}).json || {};
const ok = !r.error && !!((r.key || (r.data || {}).key || {}).id);
return [{ json: { ok, claveEnviada: e.claveEnviada, number: e.jid, text: ok ? 'Listo, ya la pasé ✅'
  : '⚠️ No pude confirmar que la cuenta salió a VENTAS MAYOR. Mira en el grupo: si no está, ponle otro emoji y lo intento de nuevo.' } }];
'@
$cvGet = { param($id, $nombre, $clave, $prop, [int]$x) [ordered]@{
  parameters = [ordered]@{ operation = 'get'; key = $clave; propertyName = $prop; keyType = 'string'; options = @{} }
  id = $id; name = $nombre; type = 'n8n-nodes-base.redis'; typeVersion = 1; position = @($x, -2420); onError = 'continueRegularOutput'; alwaysOutputData = $true; credentials = $credRedisDep } }
$cvCode = { param($id, $nombre, $js, [int]$x) [ordered]@{ parameters = [ordered]@{ jsCode = $js }; id = $id; name = $nombre; type = 'n8n-nodes-base.code'; typeVersion = 2; position = @($x, -2420) } }
$cvSi = { param($id, $nombre, $valor, [int]$x) [ordered]@{ parameters = [ordered]@{ conditions = [ordered]@{ boolean = @( ,[ordered]@{ value1 = $valor; value2 = $true } ) } }
  id = $id; name = $nombre; type = 'n8n-nodes-base.if'; typeVersion = 1; position = @($x, -2420) } }
$textoCv = '={{ JSON.stringify({ number: $json.number, text: $json.text }) }}'
$nodes += @(
  (& $cvGet 'cv280000-0011-4a00-9c00-ctaventas011' 'Redis Leer Cuenta Verificar' "={{ 'cuentaVentas:' + `$json.stanzaId }}" 'cuentaV' -1060),
  (& $cvGet 'cv280000-0012-4a00-9c00-ctaventas012' 'Redis Leer Marca Cuenta' "={{ 'cuentaVentasMarca:' + `$('Cuando lo Llama el Bot').first().json.stanzaId }}" 'marcaV' -820),
  (& $cvCode 'cv280000-0013-4a00-9c00-ctaventas013' 'Evaluar Cuenta Verificada' $evalCvCode -580),
  [ordered]@{
    parameters = [ordered]@{ operation = 'set'; key = '={{ $json.clave }}'; value = '={{ $json.marca }}'; keyType = 'string'; expire = $true; ttl = 172800 }
    id = 'cv280000-0014-4a00-9c00-ctaventas014'; name = 'Redis Guardar Marca Cuenta'; type = 'n8n-nodes-base.redis'; typeVersion = 1; position = @(-340, -2420)
    onError = 'continueRegularOutput'; credentials = $credRedisDep
  },
  [ordered]@{
    parameters = [ordered]@{ amount = 20; unit = 'seconds' }
    id = 'cv280000-0015-4a00-9c00-ctaventas015'; name = 'Esperar 20s la Cuenta'; type = 'n8n-nodes-base.wait'; typeVersion = 1.1; position = @(-100, -2420)
    webhookId = 'cv280000-0015-4a00-9c00-ctaventas015'
  },
  (& $cvGet 'cv280000-0016-4a00-9c00-ctaventas016' 'Redis Releer Marca Cuenta' "={{ `$('Evaluar Cuenta Verificada').first().json.clave }}" 'marcaV' 140),
  (& $cvGet 'cv280000-0017-4a00-9c00-ctaventas017' 'Redis Leer Cuenta Enviada' "={{ `$('Evaluar Cuenta Verificada').first().json.claveEnviada }}" 'enviadaV' 380),
  [ordered]@{
    parameters = [ordered]@{ url = 'https://docs.google.com/spreadsheets/d/e/2PACX-1vRwirpun5iWeuc7fc0mvv-nXQl-2ZyJMkOOJbNGLoh9U5qb5Hy9SRKnldeifWHp8a10MC1UK_0DU8co/pub?gid=908170655&single=true&output=csv'; options = [ordered]@{ timeout = 10000 } }
    id = 'cv280000-0029-4a00-9c00-ctaventas029'; name = 'Consultar Cuentas'; type = 'n8n-nodes-base.httpRequest'; typeVersion = 4; position = @(620, -2420)
    onError = 'continueRegularOutput'; retryOnFail = $true; maxTries = 2; waitBetweenTries = 1000; alwaysOutputData = $true
  },
  (& $cvGet 'cv280000-0030-4a00-9c00-ctaventas030' 'Redis Leer Monedas' 'monedasJK' 'monedas' 860),
  # (29/12) el turno sin saltarse ninguna y la que se uso ayer: turno_cuentas_jk.js. En otra fila, para no mover las demas.
  (& $cvGet 'cv280000-0047-4a00-9c00-ctaventas047' 'Redis Leer Turno Cuentas' 'turnoCuentasJK' 'turno' 860),
  (& $cvGet 'cv280000-0048-4a00-9c00-ctaventas048' 'Redis Leer Cuenta de Ayer' $claveUsadaAntes 'usada' 1100),
  (& $cvSi 'cv280000-0049-4a00-9c00-ctaventas049' '¿Lo Escribió?' "={{ `$('Evaluar Cuenta Verificada').first().json.que === 'pide' }}" -100),
  (& $cvCode 'cv280000-0018-4a00-9c00-ctaventas018' 'Decidir Cuenta Verificada' $decidirCvCode 1100),
  (& $cvSi 'cv280000-0019-4a00-9c00-ctaventas019' '¿Pasar la Cuenta?' '={{ $json.pasar === true }}' 1340),
  [ordered]@{
    parameters = [ordered]@{ operation = 'incr'; key = '={{ $json.claveEnviada }}'; expire = $true; ttl = 172800 }
    id = 'cv280000-0020-4a00-9c00-ctaventas020'; name = 'Redis Marcar Cuenta Enviada'; type = 'n8n-nodes-base.redis'; typeVersion = 1; position = @(1580, -2420)
    onError = 'continueRegularOutput'; alwaysOutputData = $true; credentials = $credRedisDep
  },
  (& $cvCode 'cv280000-0021-4a00-9c00-ctaventas021' 'Solo la Primera Vez' $primeraCvCode 1820),
  (& $cvSi 'cv280000-0022-4a00-9c00-ctaventas022' '¿Redis la Marcó?' '={{ $json.listo === true }}' 2060),
  [ordered]@{
    parameters = (& $evoDep 'sendText' $textoCv)
    id = 'cv280000-0023-4a00-9c00-ctaventas023'; name = 'Pasar Cuenta a VENTAS MAYOR'; type = 'n8n-nodes-base.httpRequest'; typeVersion = 4; position = @(2300, -2420)
    onError = 'continueRegularOutput'; alwaysOutputData = $true; credentials = $credEvoDep
  },
  (& $cvCode 'cv280000-0024-4a00-9c00-ctaventas024' 'Revisar Envio de la Cuenta' $revisarCvCode 2540),
  (& $cvSi 'cv280000-0025-4a00-9c00-ctaventas025' '¿Salió la Cuenta?' '={{ $json.ok === true }}' 2780),
  [ordered]@{
    parameters = [ordered]@{ operation = 'delete'; key = '={{ $json.claveEnviada }}' }
    id = 'cv280000-0026-4a00-9c00-ctaventas026'; name = 'Redis Liberar Cuenta'; type = 'n8n-nodes-base.redis'; typeVersion = 1; position = @(3020, -2260)
    onError = 'continueRegularOutput'; credentials = $credRedisDep
  },
  [ordered]@{
    parameters = (& $evoDep 'sendText' "={{ JSON.stringify({ number: `$('Revisar Envio de la Cuenta').first().json.number, text: `$('Revisar Envio de la Cuenta').first().json.text }) }}")
    id = 'cv280000-0027-4a00-9c00-ctaventas027'; name = 'Contestar a Quien Verifico'; type = 'n8n-nodes-base.httpRequest'; typeVersion = 4; position = @(3260, -2420)
    onError = 'continueRegularOutput'; retryOnFail = $true; maxTries = 2; waitBetweenTries = 1000; credentials = $credEvoDep
  },
  [ordered]@{
    parameters = (& $evoDep 'sendText' $textoCv)
    id = 'cv280000-0028-4a00-9c00-ctaventas028'; name = 'Decir que No Paso'; type = 'n8n-nodes-base.httpRequest'; typeVersion = 4; position = @(1820, -2580)
    onError = 'continueRegularOutput'; retryOnFail = $true; maxTries = 2; waitBetweenTries = 1000; credentials = $credEvoDep
  }
)
$cadenaCv = @('Redis Leer Cuenta Verificar', 'Redis Leer Marca Cuenta', 'Evaluar Cuenta Verificada', 'Redis Guardar Marca Cuenta', '¿Lo Escribió?', 'Esperar 20s la Cuenta', 'Redis Releer Marca Cuenta',
  'Redis Leer Cuenta Enviada', 'Consultar Cuentas', 'Redis Leer Monedas', 'Redis Leer Turno Cuentas', 'Redis Leer Cuenta de Ayer', 'Decidir Cuenta Verificada', '¿Pasar la Cuenta?', 'Redis Marcar Cuenta Enviada', 'Solo la Primera Vez', '¿Redis la Marcó?', 'Pasar Cuenta a VENTAS MAYOR', 'Revisar Envio de la Cuenta', '¿Salió la Cuenta?', 'Contestar a Quien Verifico')
$alternaCv = @{ '¿Pasar la Cuenta?' = '¿Cambiar la Cuenta?'; '¿Redis la Marcó?' = 'Revisar Envio de la Cuenta'; '¿Salió la Cuenta?' = 'Redis Liberar Cuenta' }
for ($i = 0; $i -lt $cadenaCv.Count - 1; $i++) {
  $ramas = @( ,@( [ordered]@{ node = $cadenaCv[$i + 1]; type = 'main'; index = 0 } ) )
  if ($alternaCv.ContainsKey($cadenaCv[$i])) { $ramas += ,@( [ordered]@{ node = $alternaCv[$cadenaCv[$i]]; type = 'main'; index = 0 } ) }
  $connections[$cadenaCv[$i]] = [ordered]@{ main = $ramas }
}
# Lo escrito no espera los 20 segundos: asi, si tambien puso la X, la X ya encuentra la cuenta cambiada.
$connections['¿Lo Escribió?'].main = @( ,@( [ordered]@{ node = 'Redis Releer Marca Cuenta'; type = 'main'; index = 0 } ) ) + @( ,@( [ordered]@{ node = 'Esperar 20s la Cuenta'; type = 'main'; index = 0 } ) )
foreach ($x in 'Redis Leer Turno Cuentas', 'Redis Leer Cuenta de Ayer', '¿Lo Escribió?') { $n = $nodes | Where-Object { $_.name -eq $x }; $n.position = @($n.position[0], -2260) }
$connections['Redis Liberar Cuenta'] = [ordered]@{ main = @( ,@( [ordered]@{ node = 'Contestar a Quien Verifico'; type = 'main'; index = 0 } ) ) }
# --- la X: queda la siguiente como la cuenta de hoy del mayor (monedasJK), se le manda a Carolina y se avisa (fila de arriba) ---
$cvEn = { param($nodo, [int]$y) $nodo.position = @($nodo.position[0], $y); $nodo }
$nodes += @(
  (& $cvEn (& $cvSi 'cv280000-0031-4a00-9c00-ctaventas031' '¿Cambiar la Cuenta?' '={{ $json.cambiar === true }}' 1580) -2740),
  [ordered]@{
    parameters = [ordered]@{ operation = 'incr'; key = '={{ $json.claveCambio }}'; expire = $true; ttl = 30 }
    id = 'cv280000-0032-4a00-9c00-ctaventas032'; name = 'Redis Candado Cambio'; type = 'n8n-nodes-base.redis'; typeVersion = 1; position = @(1820, -2740)
    onError = 'continueRegularOutput'; alwaysOutputData = $true; credentials = $credRedisDep
  },
  (& $cvEn (& $cvCode 'cv280000-0033-4a00-9c00-ctaventas033' 'Solo un Cambio' $soloUnCambioCode 2060) -2740),
  [ordered]@{
    parameters = [ordered]@{ operation = 'set'; key = 'monedasJK'; value = '={{ $json.guardar }}'; keyType = 'string'; expire = $true; ttl = 72000 }
    id = 'cv280000-0034-4a00-9c00-ctaventas034'; name = 'Redis Guardar Cuenta de Hoy'; type = 'n8n-nodes-base.redis'; typeVersion = 1; position = @(2300, -2740)
    onError = 'continueRegularOutput'; alwaysOutputData = $true; credentials = $credRedisDep
  },
  (& $cvEn (& $cvGet 'cv280000-0035-4a00-9c00-ctaventas035' 'Redis Releer Cuenta de Hoy' 'monedasJK' 'monedas' 2540) -2740),
  (& $cvEn (& $cvSi 'cv280000-0036-4a00-9c00-ctaventas036' '¿Quedó la Cuenta?' "={{ `$json.monedas === `$('Decidir Cuenta Verificada').first().json.guardar }}" 2780) -2740),
  (& $cvEn (& $cvSi 'cv280000-0050-4a00-9c00-ctaventas050' '¿Anotar el Turno?' "={{ !!`$('Decidir Cuenta Verificada').first().json.guardarTurno }}" 2780) -2900),
  [ordered]@{
    # sin vencimiento: cuanto se atrasa el turno vale para siempre (turno_cuentas_jk.js)
    parameters = [ordered]@{ operation = 'set'; key = 'turnoCuentasJK'; value = "={{ `$('Decidir Cuenta Verificada').first().json.guardarTurno }}"; keyType = 'string' }
    id = 'cv280000-0051-4a00-9c00-ctaventas051'; name = 'Redis Guardar Turno'; type = 'n8n-nodes-base.redis'; typeVersion = 1; position = @(3020, -2900)
    onError = 'continueRegularOutput'; alwaysOutputData = $true; credentials = $credRedisDep
  },
  [ordered]@{
    parameters = [ordered]@{ operation = 'delete'; key = "={{ `$('Decidir Cuenta Verificada').first().json.olvidar || `$('Evaluar Cuenta Verificada').first().json.claveEnviada }}" }
    id = 'cv280000-0037-4a00-9c00-ctaventas037'; name = 'Redis Olvidar Enviada'; type = 'n8n-nodes-base.redis'; typeVersion = 1; position = @(3020, -2740)
    onError = 'continueRegularOutput'; alwaysOutputData = $true; credentials = $credRedisDep
  },
  [ordered]@{
    parameters = (& $evoDep 'sendText' "={{ JSON.stringify({ number: `$('Evaluar Cuenta Verificada').first().json.jid, text: `$('Decidir Cuenta Verificada').first().json.decir || 'Esa no sirve, te paso la siguiente 👇' }) }}")
    id = 'cv280000-0038-4a00-9c00-ctaventas038'; name = 'Decir Esa No Sirve'; type = 'n8n-nodes-base.httpRequest'; typeVersion = 4; position = @(3260, -2740)
    onError = 'continueRegularOutput'; alwaysOutputData = $true; credentials = $credEvoDep
  },
  [ordered]@{
    parameters = (& $evoDep 'sendText' "={{ JSON.stringify({ number: `$('Evaluar Cuenta Verificada').first().json.jid, text: `$('Decidir Cuenta Verificada').first().json.texto }) }}")
    id = 'cv280000-0039-4a00-9c00-ctaventas039'; name = 'Pasar Cuenta Siguiente'; type = 'n8n-nodes-base.httpRequest'; typeVersion = 4; position = @(3500, -2740)
    onError = 'continueRegularOutput'; alwaysOutputData = $true; credentials = $credEvoDep
  },
  (& $cvEn (& $cvCode 'cv280000-0040-4a00-9c00-ctaventas040' 'Revisar Cuenta Siguiente' $revisarSigCode 3740) -2740),
  (& $cvEn (& $cvSi 'cv280000-0041-4a00-9c00-ctaventas041' '¿Llegó la Siguiente?' '={{ $json.ok === true }}' 3980) -2740),
  [ordered]@{
    parameters = [ordered]@{ operation = 'set'; key = '={{ $json.clave }}'; value = '={{ $json.valor }}'; keyType = 'string'; expire = $true; ttl = 172800 }
    id = 'cv280000-0042-4a00-9c00-ctaventas042'; name = 'Redis Anotar Siguiente'; type = 'n8n-nodes-base.redis'; typeVersion = 1; position = @(4220, -2740)
    onError = 'continueRegularOutput'; alwaysOutputData = $true; credentials = $credRedisDep
  },
  [ordered]@{
    parameters = (& $evoDep 'sendText' "={{ JSON.stringify({ number: `$('Revisar Cuenta Siguiente').first().json.number, text: `$('Revisar Cuenta Siguiente').first().json.text }) }}")
    id = 'cv280000-0043-4a00-9c00-ctaventas043'; name = 'Avisar Cuenta Cambiada'; type = 'n8n-nodes-base.httpRequest'; typeVersion = 4; position = @(4460, -2740)
    onError = 'continueRegularOutput'; retryOnFail = $true; maxTries = 2; waitBetweenTries = 1000; credentials = $credEvoDep
  },
  [ordered]@{
    parameters = [ordered]@{ operation = 'delete'; key = "={{ `$('Decidir Cuenta Verificada').first().json.claveCambio }}" }
    id = 'cv280000-0044-4a00-9c00-ctaventas044'; name = 'Redis Soltar Candado'; type = 'n8n-nodes-base.redis'; typeVersion = 1; position = @(3020, -2580)
    onError = 'continueRegularOutput'; alwaysOutputData = $true; credentials = $credRedisDep
  },
  (& $cvEn (& $cvCode 'cv280000-0045-4a00-9c00-ctaventas045' 'Cuenta sin Cambiar' $sinCambiarCode 3260) -2580),
  [ordered]@{
    parameters = (& $evoDep 'sendText' $textoCv)
    id = 'cv280000-0046-4a00-9c00-ctaventas046'; name = 'Decir que No Cambio'; type = 'n8n-nodes-base.httpRequest'; typeVersion = 4; position = @(3500, -2580)
    onError = 'continueRegularOutput'; retryOnFail = $true; maxTries = 2; waitBetweenTries = 1000; credentials = $credEvoDep
  }
)
$uneCv = { param($de, $si, $no) $r = @( ,@( [ordered]@{ node = $si; type = 'main'; index = 0 } ) ); if ($no) { $r += ,@( [ordered]@{ node = $no; type = 'main'; index = 0 } ) }; $connections[$de] = [ordered]@{ main = $r } }
& $uneCv '¿Cambiar la Cuenta?' 'Redis Candado Cambio' 'Decir que No Paso'
& $uneCv 'Redis Candado Cambio' 'Solo un Cambio'
& $uneCv 'Solo un Cambio' 'Redis Guardar Cuenta de Hoy'
& $uneCv 'Redis Guardar Cuenta de Hoy' 'Redis Releer Cuenta de Hoy'
& $uneCv 'Redis Releer Cuenta de Hoy' '¿Quedó la Cuenta?'
& $uneCv '¿Quedó la Cuenta?' '¿Anotar el Turno?' 'Redis Soltar Candado'
& $uneCv '¿Anotar el Turno?' 'Redis Guardar Turno' 'Redis Olvidar Enviada'
& $uneCv 'Redis Guardar Turno' 'Redis Olvidar Enviada'
& $uneCv 'Redis Olvidar Enviada' 'Decir Esa No Sirve'
& $uneCv 'Decir Esa No Sirve' 'Pasar Cuenta Siguiente'
& $uneCv 'Pasar Cuenta Siguiente' 'Revisar Cuenta Siguiente'
& $uneCv 'Revisar Cuenta Siguiente' '¿Llegó la Siguiente?'
& $uneCv '¿Llegó la Siguiente?' 'Redis Anotar Siguiente' 'Avisar Cuenta Cambiada'
& $uneCv 'Redis Anotar Siguiente' 'Avisar Cuenta Cambiada'
& $uneCv 'Redis Soltar Candado' 'Cuenta sin Cambiar'
& $uneCv 'Cuenta sin Cambiar' 'Decir que No Cambio'
# Salida 4 del Router ('cuentaVentas')
$routerOp = $nodes | Where-Object { $_.name -eq 'Router Operadoras' }
$routerOp.parameters.rules.values += [ordered]@{ conditions = [ordered]@{ options = [ordered]@{ typeValidation = 'loose'; leftValue = ''; caseSensitive = $true }
  conditions = @( ,[ordered]@{ id = 'op-cuentaventas'; leftValue = '={{ $json.accionPausa }}'; rightValue = 'cuentaVentas'; operator = [ordered]@{ operation = 'equals'; type = 'string' } } ); combinator = 'and' }; renameOutput = $true; outputKey = 'cuentaVentas' }
if ($connections['Router Operadoras'].main.Count -ne 4) { throw 'El Router Operadoras no tiene 4 salidas: revisar antes de agregar cuentaVentas.' }
$connections['Router Operadoras'].main += ,@( [ordered]@{ node = 'Redis Leer Cuenta Verificar'; type = 'main'; index = 0 } )

# ===== EL CLIENTE BORRO UN MENSAJE EN SU CHAT (30/12, Kelvin) =====
# Una clienta borro su pago movil 2 minutos antes de que pasara al grupo y se le pago ahi. Ahora: (1) se anota borrado:<id>, y "Debounce y
# Admin" y "Atencion al Cliente e IA" ya no usan ese mensaje; (2) si era la cuenta de un envio que ya paso y no se ha pagado, se avisa en
# su grupo que no la paguen, y lo que mande el cliente sale como DATOS CORREGIDOS (marca op.corregir); (3) si a los 2 minutos no la ha
# mandado, se le pide. Si el envio ya se pago, o lo borrado no era una cuenta, no pasa nada.
$credRedisBor = [ordered]@{ redis = [ordered]@{ id = 'SKkvpS5A65SOcmJs'; name = 'Redis memoria para Cambios JK' } }
$credSupaBor = [ordered]@{ supabaseApi = [ordered]@{ id = 'JCvvp9JkZ15OpA9E'; name = 'Supabase Cambios JK' } }
$credEvoBor = [ordered]@{ httpHeaderAuth = [ordered]@{ id = '70cMtifwmTdIqY1l'; name = 'Evolution apikey Kelvin 0380' } }
$evaluarBorCode = @'
// ¿Lo borrado era la cuenta de un envio que ya paso y que todavia no se ha pagado? (un renglon por cuenta de ese mensaje)
// Si no aparece, se mira otra vez al minuto: el pedido podia estar pasando al grupo en ese momento.
const base = $('Cuando lo Llama el Bot').first().json || {};
const lista = v => { if (Array.isArray(v)) return v; try { const x = JSON.parse(v); return Array.isArray(x) ? x : []; } catch(e){ return []; } };
const filas = $input.all().map(i => i.json).filter(r => r && r.id && !r.error && (r.estado === 'en_proceso' || r.estado === 'en_espera')
  && (Date.now() - (Date.parse(r.creado) || 0)) <= 24 * 3600000 && lista(r.cuentas).some(c => c && c.id === base.idBorrado));
if (!filas.length) return $runIndex > 0 ? [] : [{ json: { buscarOtraVez: true } }];
return filas.map(r => {
  const c = lista(r.cuentas).find(x => x && x.id === base.idBorrado), nombre = String(r.nombre_cliente || 'Cliente');
  const num = (String(c.texto || '').replace(/([0-9])[ .-](?=[0-9])/g, '$1').match(/[0-9]{8,}/g) || []).sort((a, b) => b.length - a.length)[0] || '';
  return { json: { buscarOtraVez: false, fila: r.id, espera: r.estado === 'en_espera', publicacion: String(lista(r.id_msgs_grupo)[0] || ''), nombre, whatsapp: String(r.whatsapp || ''),
    cabecera: nombre + (typeof c.monto === 'number' ? ' - $' + c.monto : ''), idCaptura: String(r.id_msg_captura || ''), datos: String(c.texto || '').slice(0, 1500), termina: num.slice(-4), total: filas.length } };
});
'@
$prepararBorCode = @'
// El aviso para el grupo donde esta esa cuenta (lo dice grupoMsg:<publicacion>; si no, transferir) y el chat del cliente.
const base = $('Cuando lo Llama el Bot').first().json || {};
let filas = [];                                             // de la segunda busqueda, si hubo; si no, de la primera
for (const vuelta of [1, 0]) if (!filas.length) try { filas = $('¿Era una Cuenta que ya Pasó?').all(0, vuelta).map(i => i.json).filter(f => f && f.fila); } catch(e){}
return $input.all().map((it, i) => {
  const f = filas[i];
  if (!f) return null;
  let p = {};
  try { const v = (it.json || {}).pubBorrada; p = (typeof v === 'string' ? JSON.parse(v) : v) || {}; } catch(e){ p = {}; }
  const jidEv = String(base.jid || '');
  const jid = String(p.jid || '') || (jidEv.split('@')[0].replace(/\D/g, '') === f.whatsapp ? jidEv : f.whatsapp + '@s.whatsapp.net');
  const grupo = String(p.grupo || '');
  const cuerpo = { number: grupo || '593961230380-1601657528@g.us',
    text: '⚠️ *' + f.cabecera + '*: el cliente BORRÓ esta cuenta' + (f.termina ? ' (termina en ' + f.termina + ')' : '') + ', *no pagar todavía*.'
      + (f.total > 1 ? '\nEran ' + f.total + ' cuentas en el mismo mensaje: revísalo con el cliente en su chat.' : '\nCuando mande la buena, te la paso aquí mismo.') };
  if (f.publicacion) cuerpo.quoted = { key: { id: f.publicacion } };
  return { json: Object.assign({}, f, { jid, grupo, cuerpo }), pairedItem: { item: i } };
}).filter(Boolean);
'@
$marcarBorCode = @'
// La marca para "Revisar Operacion": lo que mande ahora el cliente es la cuenta corregida de ESTA fila. Vale 24 horas.
// Si en un mismo mensaje iban varias cuentas no se sabe cual corrige: lo revisa la operadora con el cliente (ya se aviso en el grupo).
const filas = $('Preparar Cuenta Borrada').all().map(i => i.json);
if (filas.length !== 1) return [];
const v = filas[0];
let op = {};
try { const raw = $('Redis Leer Op Borrada').first().json.operacion; op = (typeof raw === 'string' ? JSON.parse(raw) : raw) || {}; } catch(e){ op = {}; }
if (typeof op !== 'object' || Array.isArray(op)) op = {};
const ts = Date.now();
const yaMando = !!(op.pregCorrige && String(op.pregCorrige.fila) === String(v.fila) && ts <= (op.pregCorrige.hasta || 0));     // ya mando la otra y se le pregunto si es la correccion
if (yaMando) return [];
op.corregir = { ts, hasta: ts + 24 * 3600000, fila: v.fila, borrada: true, publicacion: v.publicacion, nombre: v.nombre, cabecera: v.cabecera, idCaptura: v.idCaptura, nota: '', datos: v.datos, grupo: v.grupo };
return [{ json: { jid: v.jid, ts, operacionNueva: JSON.stringify(op) } }];
'@
$pedirBorCode = @'
// Pasaron 2 minutos. Si ya mando la cuenta (la marca se borro o cambio), o si Kelvin esta atendiendo ese chat, no se le escribe.
const m = $('Marcar Op Borrada').first().json;
let op = {}, pausa = '';
try { const raw = $('Redis Releer Op Borrada').first().json.operacion; op = (typeof raw === 'string' ? JSON.parse(raw) : raw) || {}; } catch(e){ op = {}; }
try { pausa = $('Redis Leer Pausa Borrada').first().json.pausaBot || ''; } catch(e){}
if (pausa || !op.corregir || op.corregir.ts !== m.ts) return [];
return [{ json: { number: m.jid, text: 'Vi que borraste los datos de la cuenta 🙏 Tu envío queda detenido hasta que me los pases de nuevo (banco, número, titular y cédula), porfa.' } }];
'@
$enviarBor = { param($cuerpo) [ordered]@{ method = 'POST'; url = 'http://evolution-api:8080/message/sendText/BOT%20JK%20Kelvin'; authentication = 'genericCredentialType'; genericAuthType = 'httpHeaderAuth'
  sendHeaders = $true; headerParameters = [ordered]@{ parameters = @( ,[ordered]@{ name = 'Content-Type'; value = 'application/json' } ) }; sendBody = $true; specifyBody = 'json'; jsonBody = $cuerpo; options = @{} } }
$siBor = { param($id, $valor) [ordered]@{ conditions = [ordered]@{ options = [ordered]@{ typeValidation = 'loose'; leftValue = ''; caseSensitive = $true }
  conditions = @( ,[ordered]@{ id = $id; leftValue = $valor; rightValue = $true; operator = [ordered]@{ operation = 'equals'; type = 'boolean' } } ); combinator = 'and' } } }
$nodoBor = { param($n, $nombre, $tipo, $ver, $x, $y, $params, $mas)
  $r = [ordered]@{ parameters = $params; id = ('b0300000-00{0}-4a00-9c00-borrado000{0}' -f $n); name = $nombre; type = ('n8n-nodes-base.' + $tipo); typeVersion = $ver; position = @([int]$x, [int]$y) }
  foreach ($k in $mas.Keys) { $r[$k] = $mas[$k] }
  $r }
$leeBor = [ordered]@{ onError = 'continueRegularOutput'; alwaysOutputData = $true; credentials = $credRedisBor }
$guardaBor = [ordered]@{ onError = 'continueRegularOutput'; credentials = $credRedisBor }
$enviaBor = [ordered]@{ onError = 'continueRegularOutput'; retryOnFail = $true; maxTries = 2; waitBetweenTries = 1000; alwaysOutputData = $true; credentials = $credEvoBor }
$filtroBor = "={{ 'cuentas=cs.' + JSON.stringify([{ id: `$('Cuando lo Llama el Bot').first().json.idBorrado }]) + '&estado=in.(en_proceso,en_espera)' }}"
$nodes += @(
  (& $nodoBor '11' 'Redis Anotar Borrado' 'redis' 1 -1060 -3200 ([ordered]@{ operation = 'set'; key = '={{ ''borrado:'' + $json.idBorrado }}'; value = '1'; keyType = 'string'; expire = $true; ttl = 432000 }) $guardaBor),
  (& $nodoBor '12' 'Buscar Cuenta Borrada' 'supabase' 1 -820 -3200 ([ordered]@{ resource = 'row'; operation = 'getAll'; tableId = 'transacciones_detal_por_whatsapp'; limit = 10; returnAll = $false; filterType = 'string'; filterString = $filtroBor }) ([ordered]@{ onError = 'continueRegularOutput'; alwaysOutputData = $true; credentials = $credSupaBor })),
  (& $nodoBor '13' '¿Era una Cuenta que ya Pasó?' 'code' 2 -580 -3200 ([ordered]@{ jsCode = $evaluarBorCode }) @{}),
  (& $nodoBor '14' '¿Buscar Otra Vez?' 'if' 2.2 -340 -3200 (& $siBor 'bor-otra' '={{ $json.buscarOtraVez }}') @{}),
  (& $nodoBor '15' 'Esperar 1 min la Cuenta' 'wait' 1.1 -100 -3380 ([ordered]@{ amount = 60; unit = 'seconds' }) ([ordered]@{ webhookId = 'b0300000-0015-4a00-9c00-borrado00015' })),
  (& $nodoBor '16' 'Redis Leer Pub Borrada' 'redis' 1 -100 -3200 ([ordered]@{ operation = 'get'; key = '={{ ''grupoMsg:'' + ($json.publicacion || ''nada'') }}'; propertyName = 'pubBorrada'; keyType = 'string'; options = @{} }) $leeBor),
  (& $nodoBor '17' 'Preparar Cuenta Borrada' 'code' 2 140 -3200 ([ordered]@{ jsCode = $prepararBorCode }) @{}),
  (& $nodoBor '18' '¿Ya Está en el Grupo?' 'if' 2.2 380 -3560 (& $siBor 'bor-grupo' '={{ !$json.espera }}') @{}),
  (& $nodoBor '19' 'Avisar Cuenta Borrada' 'httpRequest' 4 620 -3560 (& $enviarBor '={{ JSON.stringify($json.cuerpo) }}') $enviaBor),
  (& $nodoBor '20' 'Datos Cuenta Borrada' 'code' 2 380 -3380 ([ordered]@{ jsCode = "// Si nadie manda la cuenta buena, de noche sale con el aviso (Liberar operaciones de la noche mira esta nota).`nreturn `$input.all().map((i, n) => ({ json: { filaId: i.json.fila, notas: 'CUENTA BORRADA por el cliente: no pagar hasta que mande la buena' }, pairedItem: { item: n } }));" }) @{}),
  (& $nodoBor '21' 'Anotar Borrada en Supabase' 'supabase' 1 620 -3380 ([ordered]@{ resource = 'row'; operation = 'update'; tableId = 'transacciones_detal_por_whatsapp'; filterType = 'string'; filterString = "={{ 'id=eq.' + `$json.filaId + '&estado=in.(en_proceso,en_espera)' }}"; dataToSend = 'autoMapInputData'; inputsToIgnore = 'filaId' }) ([ordered]@{ onError = 'continueRegularOutput'; credentials = $credSupaBor })),
  (& $nodoBor '22' 'Redis Leer Op Borrada' 'redis' 1 380 -3200 ([ordered]@{ operation = 'get'; key = '={{ ''op:'' + $json.jid }}'; propertyName = 'operacion'; keyType = 'string'; options = @{} }) ([ordered]@{ onError = 'continueRegularOutput'; alwaysOutputData = $true; executeOnce = $true; credentials = $credRedisBor })),
  (& $nodoBor '23' 'Marcar Op Borrada' 'code' 2 620 -3200 ([ordered]@{ jsCode = $marcarBorCode }) @{}),
  (& $nodoBor '24' 'Redis Guardar Op Borrada' 'redis' 1 860 -3200 ([ordered]@{ operation = 'set'; key = '={{ ''op:'' + $json.jid }}'; value = '={{ $json.operacionNueva }}'; keyType = 'string'; expire = $true; ttl = 432000 }) $guardaBor),
  (& $nodoBor '25' 'Esperar 2 min la Buena' 'wait' 1.1 1100 -3200 ([ordered]@{ amount = 120; unit = 'seconds' }) ([ordered]@{ webhookId = 'b0300000-0025-4a00-9c00-borrado00025' })),
  (& $nodoBor '26' 'Redis Releer Op Borrada' 'redis' 1 1340 -3200 ([ordered]@{ operation = 'get'; key = "={{ 'op:' + `$('Marcar Op Borrada').first().json.jid }}"; propertyName = 'operacion'; keyType = 'string'; options = @{} }) $leeBor),
  (& $nodoBor '27' 'Redis Leer Pausa Borrada' 'redis' 1 1580 -3200 ([ordered]@{ operation = 'get'; key = "={{ 'pausaBot:' + `$('Marcar Op Borrada').first().json.jid }}"; propertyName = 'pausaBot'; keyType = 'string'; options = @{} }) $leeBor),
  (& $nodoBor '28' '¿Sigue sin la Buena?' 'code' 2 1820 -3200 ([ordered]@{ jsCode = $pedirBorCode }) @{}),
  (& $nodoBor '29' 'Pedir Cuenta al Cliente' 'httpRequest' 4 2060 -3200 (& $enviarBor '={{ JSON.stringify($json) }}') $enviaBor)
)
$uneBor = { param($de, $a) $r = @(); foreach ($sal in $a) { $r += ,@( $sal | ForEach-Object { [ordered]@{ node = $_; type = 'main'; index = 0 } } ) }; $connections[$de] = [ordered]@{ main = $r } }
& $uneBor 'Redis Anotar Borrado' @( ,@('Buscar Cuenta Borrada') )
& $uneBor 'Buscar Cuenta Borrada' @( ,@('¿Era una Cuenta que ya Pasó?') )
& $uneBor '¿Era una Cuenta que ya Pasó?' @( ,@('¿Buscar Otra Vez?') )
& $uneBor '¿Buscar Otra Vez?' @( @('Esperar 1 min la Cuenta'), @('Redis Leer Pub Borrada') )
& $uneBor 'Esperar 1 min la Cuenta' @( ,@('Buscar Cuenta Borrada') )
& $uneBor 'Redis Leer Pub Borrada' @( ,@('Preparar Cuenta Borrada') )
# El orden importa: la rama que espera 2 minutos va de ultima (y mas abajo en el canvas), o el aviso al grupo saldria tarde.
& $uneBor 'Preparar Cuenta Borrada' @( ,@('¿Ya Está en el Grupo?', 'Datos Cuenta Borrada', 'Redis Leer Op Borrada') )
& $uneBor '¿Ya Está en el Grupo?' @( ,@('Avisar Cuenta Borrada') )
& $uneBor 'Datos Cuenta Borrada' @( ,@('Anotar Borrada en Supabase') )
& $uneBor 'Redis Leer Op Borrada' @( ,@('Marcar Op Borrada') )
& $uneBor 'Marcar Op Borrada' @( ,@('Redis Guardar Op Borrada') )
& $uneBor 'Redis Guardar Op Borrada' @( ,@('Esperar 2 min la Buena') )
& $uneBor 'Esperar 2 min la Buena' @( ,@('Redis Releer Op Borrada') )
& $uneBor 'Redis Releer Op Borrada' @( ,@('Redis Leer Pausa Borrada') )
& $uneBor 'Redis Leer Pausa Borrada' @( ,@('¿Sigue sin la Buena?') )
& $uneBor '¿Sigue sin la Buena?' @( ,@('Pedir Cuenta al Cliente') )
# Salida 5 del Router ('borrado')
$routerOp.parameters.rules.values += [ordered]@{ conditions = [ordered]@{ options = [ordered]@{ typeValidation = 'loose'; leftValue = ''; caseSensitive = $true }
  conditions = @( ,[ordered]@{ id = 'op-borrado'; leftValue = '={{ $json.accionPausa }}'; rightValue = 'borrado'; operator = [ordered]@{ operation = 'equals'; type = 'string' } } ); combinator = 'and' }; renameOutput = $true; outputKey = 'borrado' }
if ($connections['Router Operadoras'].main.Count -ne 5) { throw 'El Router Operadoras no tiene 5 salidas: revisar antes de agregar borrado.' }
$connections['Router Operadoras'].main += ,@( [ordered]@{ node = 'Redis Anotar Borrado'; type = 'main'; index = 0 } )

# ===== LO DEL DETAL QUE SALE POR UN GRUPO DEL MAYOR (30/12, Kelvin; reglas en detal_por_mayor_jk.js) =====
# El capture que responde los datos en el grupo del pais le llega al cliente (como siempre) y ademas vuelve a transferir, citando la copia de
# constancia. Si lo ponen en la copia, al reves. Una sola vez (entregado:<publicacion del pais>).
$porMayorOp = Leer-JsCv 'detal_por_mayor_jk.js'
$nodoOp = { param($nom) $x = $nodes | Where-Object { $_.name -eq $nom }; if(-not $x){ throw ('No existe el nodo ' + $nom) }; $x }
$cambiaOp = { param($txt, $de, $a) $txt = $txt.Replace("`r`n", "`n"); $de = $de.Replace("`r`n", "`n"); $a = $a.Replace("`r`n", "`n"); if(($txt.Split(@($de), [StringSplitOptions]::None).Count - 1) -ne 1){ throw ('No encontre (una vez): ' + $de) }; $txt.Replace($de, $a) }
$rpOp = (& $nodoOp 'Revisar Pedido').parameters
$rpOp.jsCode = $porMayorOp + "`n" + (& $cambiaOp $rpOp.jsCode "  forzar: !!(base.forzar && p.publicacion)`n};" @'
  forzar: !!(base.forzar && p.publicacion && !p.constancia)
};
// Salio por el grupo de un pais: el mismo capture va a los dos grupos.
comun.pareja = parejaJK(p, String(base.stanzaId || ''));
comun.regreso = regresoJK(comun.pareja, String(base.jidGrupo || ''), comun.nombre);
comun.citarAqui = p.constancia ? String(base.stanzaId || '') : publicacion;
'@)
$rpOp.jsCode = & $cambiaOp $rpOp.jsCode 'if (yaSeEntrego){' "if (yaSeEntrego){`n  if (base.deBot) return [];          // es el capture que el propio bot devolvio al otro grupo"
$avRep = (& $nodoOp 'Avisar Repetido').parameters
$avRep.jsonBody = & $cambiaOp $avRep.jsonBody 'id: $json.stanzaId' 'id: ($json.citarAqui || $json.stanzaId)'
$cfG = (& $nodoOp 'Confirmar en el Grupo').parameters
$cfG.jsonBody = '={{ JSON.stringify({ number: $("Revisar Pedido").first().json.jidGrupo, text: ($("Revisar Pedido").first().json.regreso ? $("Revisar Pedido").first().json.regreso.aqui : "Enviado a " + $("Revisar Pedido").first().json.nombre + " OK"), quoted: { key: { id: ($("Revisar Pedido").first().json.regreso ? $("Revisar Pedido").first().json.idFoto : $("Revisar Pedido").first().json.stanzaId) } } }) }}'
$cfS = (& $nodoOp 'Confirmar sin Cita').parameters
$cfS.jsonBody = '={{ JSON.stringify({ number: $("Revisar Pedido").first().json.jidGrupo, text: ($("Revisar Pedido").first().json.regreso ? $("Revisar Pedido").first().json.regreso.aqui : "Enviado a " + $("Revisar Pedido").first().json.nombre + " OK") }) }}'
$mAv = (& $nodoOp 'Marcar Aviso No Cuadra').parameters
$mAv.value = & $cambiaOp $mAv.value '.json.idFoto }) }}' '.json.idFoto, pareja: $(''Revisar Pedido'').first().json.pareja }) }}'
# "Verificar datos" pedido en la copia: la correccion va al grupo del pais, que es donde se paga
$pcd = (& $nodoOp 'Preparar Corregir Datos').parameters
$pcd.jsCode = & $cambiaOp $pcd.jsCode "jidGrupo: String(base.jidGrupo || '')," "jidGrupo: String(base.jidGrupo || ''), grupoPago: String((p.constancia && p.grupo) || base.jidGrupo || ''),"
$mcd = (& $nodoOp 'Marcar Corregir Datos').parameters
$mcd.jsCode = & $cambiaOp $mcd.jsCode "grupo: String(v.jidGrupo || '') };" "grupo: String(v.grupoPago || v.jidGrupo || '') };"
# El aviso de cuenta borrada tambien sale en la copia
$pcb = (& $nodoOp 'Preparar Cuenta Borrada').parameters
$pcb.jsCode = & $cambiaOp $pcb.jsCode "return { json: Object.assign({}, f, { jid, grupo, cuerpo }), pairedItem: { item: i } };" "const cuerpoCopia = (grupo && p.copia) ? { number: '593961230380-1601657528@g.us', text: cuerpo.text, quoted: { key: { id: String(p.copia) } } } : null;`n  return { json: Object.assign({}, f, { jid, grupo, cuerpo, cuerpoCopia }), pairedItem: { item: i } };"
$credOpenPm = (& $nodoOp 'Leer Comprobante Operadora').credentials
$compara = (& $nodoOp 'Revisar Comprobante').parameters.jsCode
$iLee = $compara.IndexOf('let leido = {};'); $fLee = $compara.IndexOf('let filas = [];'); $iEv = $compara.IndexOf('const listaDe = v =>'); $fEv = $compara.IndexOf('// ---------- con que cuenta se compara')
if($iLee -lt 0 -or $fLee -le $iLee -or $iEv -lt $fLee -or $fEv -le $iEv){ throw 'Revisar Comprobante cambio: revisar el capture sin citar' }
$comparaSin = (& $cambiaOp $compara.Substring($iLee, $fLee - $iLee) "$('Leer Comprobante Operadora')" "$('Leer Capture sin Citar')") + $compara.Substring($iEv, $fEv - $iEv)
$pmCode = { param($n, $nombre, $js, $x, $y) [ordered]@{ parameters = [ordered]@{ jsCode = $js }; id = ('d0300000-00{0}-4a00-9c00-pormayor00{0}' -f $n); name = $nombre; type = 'n8n-nodes-base.code'; typeVersion = 2; position = @([int]$x, [int]$y) } }
$pmEvo = { param($n, $nombre, $ruta, $cuerpo, $x, $y) [ordered]@{ parameters = (& $evoDep $ruta $cuerpo); id = ('d0300000-00{0}-4a00-9c00-pormayor00{0}' -f $n); name = $nombre; type = 'n8n-nodes-base.httpRequest'; typeVersion = 4; position = @([int]$x, [int]$y)
  onError = 'continueRegularOutput'; retryOnFail = $true; maxTries = 2; waitBetweenTries = 1000; alwaysOutputData = $true; credentials = $credEvoDep } }
$clonOp = { param($de, $n, $nombre, $x, $y) $o = & $nodoOp $de; $c = [ordered]@{}; foreach($k in $o.Keys){ $c[$k] = $o[$k] }; $c.id = ('d0300000-00{0}-4a00-9c00-pormayor00{0}' -f $n); $c.name = $nombre; $c.position = @([int]$x, [int]$y); $c }
$nodes += @(
  # --- el capture vuelve al otro grupo ---
  (& $pmCode '11' 'Preparar Regreso' @'
// El capture va al OTRO grupo de la misma transferencia, citando alla su mensaje de datos. Si no se pudo anotar que ya se entrego, no se
// manda: el bot veria su propia foto citada y la tomaria por otra entrega.
const p = $('Revisar Pedido').first().json || {}, f = $('Bajar Foto Operadora').first().json || {};
if (!p.regreso || !f.base64 || ($input.first().json || {}).error) return [];
const cuerpo = { number: p.regreso.otro.number, mediatype: 'image', mimetype: f.mimetype || 'image/jpeg', media: f.base64 };
return [{ json: { conCita: Object.assign({}, cuerpo, p.regreso.otro.citar ? { quoted: { key: { id: p.regreso.otro.citar } } } : {}), sinCita: cuerpo } }];
'@ 1660 -500),
  (& $pmEvo '12' 'Mandar Capture al Otro Grupo' 'sendMedia' '={{ JSON.stringify($json.conCita) }}' 1900 -500),
  [ordered]@{ parameters = [ordered]@{ conditions = [ordered]@{ boolean = @( ,[ordered]@{ value1 = '={{ !!$json.error }}'; value2 = '={{true}}' } ) } }; id = 'd0300000-0013-4a00-9c00-pormayor0013'; name = '¿Falló la Cita del Otro?'; type = 'n8n-nodes-base.if'; typeVersion = 1; position = @(2140, -500) },
  (& $pmEvo '14' 'Mandar Capture sin Cita' 'sendMedia' '={{ JSON.stringify($("Preparar Regreso").first().json.sinCita) }}' 2380 -660),
  (& $pmCode '15' 'Armar Confirmacion del Otro' ($porMayorOp + @'

// Citando el capture que se acaba de mandar: "Enviado al cliente ...". Si el capture no salio, se dice.
const p = $('Revisar Pedido').first().json, id = idMensajeJK($input.first().json);
return [{ json: id ? { number: p.regreso.otro.number, text: p.regreso.otro.texto, quoted: { key: { id } } }
  : { number: p.regreso.otro.number, text: p.regreso.otro.texto + '\n(no pude poner aquí el capture)', quoted: { key: { id: p.regreso.otro.citar } } } }];
'@) 2620 -500),
  (& $pmEvo '16' 'Confirmar en el Otro Grupo' 'sendText' '={{ JSON.stringify($json) }}' 2860 -500),
  [ordered]@{ parameters = [ordered]@{ operation = 'set'; key = "={{ 'fotoEntregada:' + `$('Revisar Pedido').first().json.idFoto }}"; value = '1'; keyType = 'string'; expire = $true; ttl = 3600 }
    id = 'd0300000-0017-4a00-9c00-pormayor0017'; name = 'Redis Anotar Foto Entregada'; type = 'n8n-nodes-base.redis'; typeVersion = 1; position = @(1660, -340); onError = 'continueRegularOutput'; credentials = $credRedisDep },
  # --- el aviso de cuenta borrada, en los dos ---
  (& $pmCode '18' 'Avisos de la Borrada' "// En el grupo donde se paga y, si salio por el grupo de un pais, tambien en la copia de transferir.`nreturn [].concat(...`$input.all().map((it, i) => [it.json.cuerpo, it.json.cuerpoCopia].filter(Boolean).map(cuerpo => ({ json: { cuerpo }, pairedItem: { item: i } }))));" 500 -3700),
  # --- el capture que llega sin citar al grupo de un pais ---
  (& $pmCode '21' '¿Foto en Grupo de País?' "// Solo en los grupos de pais (en transferir no se pregunta nada).`nconst b = `$('Cuando lo Llama el Bot').first().json || {};`nreturn b.grupoPais ? [{ json: b }] : [];" 300 -3900),
  [ordered]@{ parameters = [ordered]@{ amount = 120; unit = 'seconds' }; id = 'd0300000-0022-4a00-9c00-pormayor0022'; name = 'Esperar 2 min el Punto'; type = 'n8n-nodes-base.wait'; typeVersion = 1.1; position = @(540, -3900); webhookId = 'd0300000-0022-4a00-9c00-pormayor0022' },
  [ordered]@{ parameters = [ordered]@{ operation = 'get'; key = "={{ 'fotoEntregada:' + `$('Cuando lo Llama el Bot').first().json.idFoto }}"; propertyName = 'yaFoto'; keyType = 'string'; options = @{} }
    id = 'd0300000-0023-4a00-9c00-pormayor0023'; name = 'Redis Leer Foto Entregada'; type = 'n8n-nodes-base.redis'; typeVersion = 1; position = @(780, -3900); onError = 'continueRegularOutput'; alwaysOutputData = $true; credentials = $credRedisDep },
  [ordered]@{ parameters = [ordered]@{ resource = 'row'; operation = 'getAll'; tableId = 'transacciones_detal_por_whatsapp'; returnAll = $false; limit = 200; filterType = 'string'; filterString = "={{ 'estado=eq.en_proceso&publicado_en=gte.' + new Date(Date.now() - 48 * 3600000).toISOString() + '&order=publicado_en.desc' }}" }
    id = 'd0300000-0024-4a00-9c00-pormayor0024'; name = 'Leer Pendientes del Detal'; type = 'n8n-nodes-base.supabase'; typeVersion = 1; position = @(1020, -3900); onError = 'continueRegularOutput'; alwaysOutputData = $true; credentials = $credSupaBor },
  (& $pmCode '25' '¿Hay del Detal Ahí?' ($porMayorOp + @'

// Por aqui tambien pasan los captures del Mayor: si no hay nada del detal sin pagar en este grupo, o la foto ya se entrego, se acaba.
const b = $('Cuando lo Llama el Bot').first().json || {};
let ya = ''; try { ya = $('Redis Leer Foto Entregada').first().json.yaFoto || ''; } catch(e){}
const pend = ya ? [] : pendientesAhiJK($input.all().map(i => i.json), b.jidGrupo, b.grupoNombre, Date.now());
return pend.length ? [{ json: { idFoto: b.idFoto, pend } }] : [];
'@) 1260 -3900),
  (& $clonOp 'Bajar Foto Operadora' '26' 'Bajar Capture sin Citar' 1500 -3900),
  (& $clonOp 'Foto Operadora a Binario' '27' 'Capture sin Citar a Binario' 1740 -3900),
  (& $clonOp 'Leer Comprobante Operadora' '28' 'Leer Capture sin Citar' 1980 -3900),
  (& $pmCode '29' '¿Es de una del Detal?' ($porMayorOp + "`n" + $comparaSin + @'

// Solo si algun dato del capture coincide con una cuenta del detal pendiente se pide que lo citen. NO se entrega nada: no se adivina.
const b = $('Cuando lo Llama el Bot').first().json || {}, pend = $('¿Hay del Detal Ahí?').first().json.pend || [];
if (leido.es_comprobante === false || !Object.keys(leido).length || !pend.some(r => evaluar(r).resultado === 'si')) return [];
return [{ json: { number: b.jidGrupo, text: AVISO_SIN_CITAR_JK, quoted: { key: { id: b.idFoto } } } }];
'@) 2220 -3900),
  (& $pmEvo '30' 'Pedir que lo Citen' 'sendText' '={{ JSON.stringify($json) }}' 2460 -3900)
)
(& $nodoOp 'Redis Guardar Ultima Foto').parameters.ttl = '={{ $json.grupoPais ? 1800 : 600 }}'
& $uneBor 'Redis Marcar Entregado' @( ,@('Marcar Enviada en Supabase', 'Redis Anotar Foto Entregada', 'Preparar Regreso') )
& $uneBor 'Preparar Regreso' @( ,@('Mandar Capture al Otro Grupo') )
& $uneBor 'Mandar Capture al Otro Grupo' @( ,@('¿Falló la Cita del Otro?') )
& $uneBor '¿Falló la Cita del Otro?' @( @('Mandar Capture sin Cita'), @('Armar Confirmacion del Otro') )
& $uneBor 'Mandar Capture sin Cita' @( ,@('Armar Confirmacion del Otro') )
& $uneBor 'Armar Confirmacion del Otro' @( ,@('Confirmar en el Otro Grupo') )
& $uneBor '¿Ya Está en el Grupo?' @( ,@('Avisos de la Borrada') )
& $uneBor 'Avisos de la Borrada' @( ,@('Avisar Cuenta Borrada') )
$cadenaPm = @('Redis Guardar Ultima Foto', '¿Foto en Grupo de País?', 'Esperar 2 min el Punto', 'Redis Leer Foto Entregada', 'Leer Pendientes del Detal', '¿Hay del Detal Ahí?', 'Bajar Capture sin Citar', 'Capture sin Citar a Binario', 'Leer Capture sin Citar', '¿Es de una del Detal?', 'Pedir que lo Citen')
for ($i = 0; $i -lt $cadenaPm.Count - 1; $i++) { & $uneBor $cadenaPm[$i] @( ,@($cadenaPm[$i + 1]) ) }

$wf = [ordered]@{
  name = 'Bot JK - Grupos de Operadoras'
  nodes = $nodes
  connections = $connections
  settings = [ordered]@{ executionOrder = 'v1'; timezone = 'America/Guayaquil' }
}
$salida = Join-Path $PSScriptRoot 'workflow_operadoras.json'
$json = $wf | ConvertTo-Json -Depth 40
[System.IO.File]::WriteAllText($salida, $json, (New-Object System.Text.UTF8Encoding($false)))
Write-Host ('JSON generado: ' + $salida + ' | nodos: ' + $nodes.Count)
