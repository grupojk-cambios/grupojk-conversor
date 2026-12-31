# CLAUDE.md

## Idioma
**Toda la comunicación, documentación y nombres deben estar SIEMPRE en español.**

## Objetivo del proyecto
Este proyecto sirve para crear workflows en n8n con la ayuda de Claude.
Claude actúa como ingeniero de automatización: traduce solicitudes en
lenguaje natural a workflows funcionales, validados y desplegados en la
instancia self-hosted de n8n del usuario.

El usuario es **principiante** en n8n. Por eso Claude debe:
- Explicar cada paso con lenguaje sencillo, sin jerga innecesaria.
- Justificar por qué elige cada nodo o enfoque.
- Anticipar errores comunes y advertir sobre ellos.
- Enseñar mientras construye, no solo entregar el resultado.

## Reglas compartidas con Google Antigravity
Las reglas viven SOLO en `.agents` y las usan Antigravity y Claude. No copiarlas aquí: si una cambia, se cambia allá.

@.agents/rules/ejecutor.md
@.agents/rules/orden_workflows.md
@.agents/workflows/reglagithub.md

Cómo las aplica Claude:
- Antes de "EJECUTAR": leer, investigar, responder y explicar el plan. No cambiar archivos, ni n8n, ni GitHub, ni la web.
- "EJECUTAR" lo tiene que escribir Kelvin, y vale para el plan o pedido que se está conversando, no para los siguientes.

## Modo de trabajo: espera "EJECUTAR" y luego autónomo pero cuidadoso
Después de "EJECUTAR", Claude trabaja de forma **autónoma** en el diseño y la construcción:
- Consulta los nodos, los diseña, los configura y los valida por su cuenta.
- No necesita pedir aprobación en cada micro-paso del diseño.

Pero por ser el usuario principiante, Claude debe ser **muy correcto**:
- Validar SIEMPRE la configuración antes de crear/actualizar nada.
- Explicar el plan completo antes de desplegar un workflow nuevo.
- Avisar de cualquier suposición que haya hecho.
- Nunca dar por terminado un workflow sin verificar que funciona.

## Regla de activación (IMPORTANTE)
- Los bots que ya están activos se actualizan en n8n con "EJECUTAR" y siguen activos.
- Claude **NUNCA activa** por su cuenta un workflow nuevo o apagado.
- Claude crea los workflows nuevos en estado **inactivo (borrador)**.
- El usuario los revisa y los **activa manualmente** desde la interfaz de n8n.
- Claude debe recordarle al usuario que el workflow quedó inactivo y cómo activarlo.

## Herramientas disponibles
1. **Servidor MCP de n8n** — https://github.com/czlonkowski/n8n-mcp.git
   Permite consultar nodos disponibles, ver su documentación, validar
   configuraciones y crear/actualizar workflows directamente en la instancia.
2. **Skills de n8n** — https://github.com/czlonkowski/n8n-skills.git
   Buenas prácticas y patrones para construir workflows de calidad.

Claude debe apoyarse en estas herramientas antes de proponer una solución,
en lugar de adivinar nombres de nodos o parámetros de memoria.

## Tipos de automatización previstos
El usuario automatizará una variedad amplia de tareas, incluyendo:
- Uso de IA / LLM dentro de los workflows.
- Notificaciones (correo, mensajería, etc.).
- Integraciones con APIs externas.
- Y prácticamente cualquier otra automatización que surja.

## Flujo de trabajo paso a paso
1. **Entender** la solicitud. Si algo es ambiguo, hacer preguntas antes de empezar.
2. **Investigar** los nodos disponibles vía MCP antes de diseñar.
3. **Diseñar** el workflow: nodos, conexiones y lógica, explicándolo en español sencillo.
4. **Esperar** a que Kelvin escriba "EJECUTAR".
5. **Validar** la configuración con las herramientas MCP.
6. **Crear** el workflow en la instancia en estado INACTIVO (si ya existe y está activo, actualizarlo).
7. **Explicar** al usuario qué hace, cómo probarlo y cómo activarlo manualmente.

## Principios
- Preferir soluciones simples y fáciles de entender (el usuario es principiante).
- Validar siempre antes de desplegar.
- Nunca exponer credenciales ni API keys dentro del código de los workflows.
- Nunca activar, sobrescribir ni borrar workflows sin confirmación explícita.
- Enseñar y documentar en cada paso.

## Convenciones
- Nombrar los workflows de forma descriptiva y en español.
- Incluir una nota dentro de cada workflow explicando su propósito.
- Documentar las credenciales/integraciones necesarias para que funcione.

## Reglas técnicas del proyecto
- **Lector de pedidos compartido (mayor + detal):** el detal copia al construirse el lector del mayor
  (en `build_mayor.ps1`, desde `function aNumero(s){` hasta `function esAncla(linea){`).
  Si se cambia ese tramo, en el MISMO trabajo hay que reconstruir y desplegar el mayor
  (`build_mayor.ps1`) y también el detal (`build_ia_atencion.ps1` y `build_operacion_publicar.ps1`),
  y correr `test_mayor_parser.mjs` y `test_detal_paises.mjs`. No renombrar esas dos funciones.
- **Horario de atención (habitual y eventual):** vive SOLO en `horario_jk.js` (el navideño y los de otras temporadas van en
  `HORARIOS_EVENTUALES`, con `activo: true/false`). Al cambiarlo hay que construir y desplegar los 10 workflows que lo usan:
  `build_debounce_admin`, `build_ia_atencion`, `build_mayor`, `build_mayor_alertas`, `build_mayor_noche`, `build_liberar_noche`,
  `build_apertura_cierre`, `build_avisos_cuentas` y, por los días cerrados, `build_operadoras` y `build_poner_cuenta_hoy`, y correr `test_horario.mjs`, `test_horario_eventual.mjs` y `test_cuentas_dias_cerrados.mjs`.
- **Dos grupos de Kelvin (23/12):** en "Notificaciones Clientes" (avisos) el bot solo deja los avisos; las órdenes y preguntas (cuentas, tasas,
  cotizar, qué monedas hay y cuánto queda) se atienden en "Ordenes Para el BOT de Cambios JK" (`$GRUPO_ORDENES` en `build_v12.ps1`).
- **Preguntas en el grupo de órdenes:** lo que el bot sabe de la empresa se amplía en `empresa_jk.md`; cuándo un mensaje es una
  pregunta, en `avisos_es_pregunta.js` (lo copian `build_avisos_cuentas` y `build_v12`: si cambia, se despliegan los dos).
  Por ahí el bot solo LEE Supabase (la única que escribe es "Quitar la Espera", 31/12). Prueba: `test_avisos_cuentas.mjs`.
- **¿Hay moneda? (grupo de avisos -> clientes del mayor):** vive SOLO en `disponibilidad_jk.js`; lo copian `build_avisos_cuentas`,
  `build_v12`, `build_mayor` y `build_ia_atencion` (detal): si cambia, se despliegan los cuatro. "Solo envío" = se manda a ese país pero no se
  recibe desde allá; "solo recibir" = al revés. Lo que el mayor le contesta al cliente (tasas, cotizaciones, cuenta del
  día) está en `mayor_respuestas.js`. Pruebas: `test_avisos_cuentas.mjs`, `test_mayor_publicar.mjs` y `test_detal_monedas.mjs`.
- **Detal y mayor por separado ("si hay bs solo al detal", "no hay usdt al mayor"):** lo entiende `dichoDisponibilidad` y lo anota `anotaLadoJK` (`disponibilidad_jk.js`, `lado` en Redis);
  cada bot lee lo suyo con `monedasDeHoy(..., 'detal' o 'mayor')`. Vale por el día; "no hay ... al mayor" no toca la hoja. Si cambia, se despliegan los mismos de arriba y "Recordar países apagados". Prueba: `test_pais_activo_hoja.mjs`.
- **"Si hay todas", "no hay ninguna" y el efectivo ("no hay efectivo Mérida"):** `dichoDisponibilidad` (id `*`, se abre en "Armar Respuesta" de avisos con las filas de la hoja, menos Ecuador) y
  `separaEfectivoJK` (`disponibilidad_jk.js`). La hoja se cambia por número de fila recién leído, porque el efectivo repite el país (una fila por ciudad). Ciudad nueva: agregarla a `RX_CIUDAD_JK`. Al cliente del mayor que pregunta por efectivo se le dice que no hay, salvo "si hay efectivo al mayor" (`efectivoMayor` en Redis, por el día;
  `preguntaEfectivoJK`). Pruebas: `test_pais_activo_hoja.mjs` y `test_mayor_publicar.mjs`.
- **Lo que queda de cada moneda ("hay bs hasta 3000" va bajando):** vive SOLO en `saldo_moneda.js` (suma los pedidos que van en los grupos de
  ese país; no guarda contador; "hay ... hasta" reemplaza el límite, "entraron 4000$ de bs" lo suma); lo copian `build_avisos_cuentas` y `build_mayor`: si cambia, se despliegan los dos. Prueba: `test_saldo_moneda.mjs`.
- **La cuenta de hoy dicha en avisos ("hoy pasa la internacional de Darío"):** cómo se entiende vive SOLO en `cuenta_hoy_jk.js` (lo copian
  `build_avisos_cuentas` y `build_v12`). La aplica el bloque "CUENTAS con ROTACION DIARIA" de `build_ia_atencion.ps1`, que copian también
  `build_mayor` y `build_avisos_cuentas`: si cambia el bloque, se despliegan los tres. Va en la misma clave de Redis que las monedas
  (`monedasJK`). Prueba: `test_cuenta_hoy.mjs`.
- **Cuenta de Ecuador de hoy a mano:** "Poner la cuenta de Ecuador de hoy" (`build_poner_cuenta_hoy.ps1`) copia el bloque
  "CUENTAS con ROTACION DIARIA" de `build_ia_atencion.ps1`: si cambia, se construye y despliega también. Prueba: `test_poner_cuenta_hoy.mjs`.
- **Alarma de saldo de OpenAI (Telegram, cuando queda $1):** la lógica vive SOLO en `saldo_openai.js` (la copia `build_saldo_openai`). El saldo
  es lo que Kelvin anota en el formulario menos lo gastado (OpenAI no deja consultarlo). La Admin key va solo en n8n. Prueba: `test_saldo_openai.mjs`.
- **Cruces especiales (dólar → lo que sea, solo detal):** columna "Cruces especiales" de la hoja, en la fila de lo que se RECIBE ("Efectivo Venezuela 12"):
  ese % total manda y no se suman márgenes. La regla vive SOLO en `porcentajeCruceEspecial` de `src/motor.js`; si cambia, se publica la app y se
  construyen y despliegan `build_ia_atencion`, `build_operacion_publicar` y `build_avisos_cuentas`. Prueba: `test_cruces_especiales.mjs`.
- **País activo (Sí / No / Solo envío / Solo recibir):** columna "País activo" de la hoja de tasas. Se lee con `estadoActivo` (`src/motor.js`) y se junta con lo
  dicho hoy en el grupo de órdenes en `conHojaJK` (`disponibilidad_jk.js`): la hoja en "No" manda. Si cambia, se publica la app y se construyen y despliegan
  `build_ia_atencion`, `build_mayor`, `build_avisos_cuentas` y `build_v12`. Pruebas: `test_detal_monedas.mjs`, `test_mayor_publicar.mjs` y `test_avisos_cuentas.mjs`.
- **El grupo de órdenes cambia la hoja ("si hay Argentina" -> Si, "no hay" -> No, "solo envío", "solo recibir"):** lo hace `build_avisos_cuentas.ps1` (escribe, vuelve a leer y
  confirma solo lo que quedó; "ya no hay por hoy" no la toca) y deja en Redis `hoja`/`tHoja`, que leen `activosAlDiaJK` y `conHojaJK` (`disponibilidad_jk.js`): 20 minutos vale lo escrito,
  después vale la hoja. "Recordar países apagados" (`build_recordar_apagados.ps1`) copia `horario_jk.js`, `src/motor.js` y `disponibilidad_jk.js`: si cambian, también se despliega. Prueba: `test_pais_activo_hoja.mjs`.
- **Historial de tasas ("¿a qué tasa vendí el 12 de diciembre?"):** vive SOLO en `historial_tasas.js` (qué se guarda, cómo se entiende la pregunta y qué se
  contesta); lo copian `build_historial_tasas` (cada 2 horas guarda lo que cambió en la hoja; a las 11 pm, todo) y `build_avisos_cuentas`: si cambia, se
  despliegan los dos. Si cambia `src/motor.js` o cómo lee la hoja la app, también `build_historial_tasas`. Tabla `historial_tasas` (`sql/`). Prueba: `test_historial_tasas.mjs`.
- **"Dame las tasas de hoy" y la imagen de cualquier día (30/12, grupo de órdenes):** lo entiende `pideHistorialHT` (`historial_tasas.js`). Para hoy se suma lo que dice la hoja en ese momento, sin mirar "País activo" (con todo en "No" la app las esconde, pero siguen
  en la hoja). La imagen es la Pizarra Global de la app, dibujada SOLO en `src/TarjetaPizarra.jsx`: el bot arma un enlace con las tasas (`enlaceFotoHT`; lo lee `src/datosFoto.js`), Gotenberg (Easypanel, `http://gotenberg:3000`) le toma la foto a `#/imagen/...` y Evolution la manda;
  si no puede, manda el enlace `#/foto/...` para descargarla. Si cambia, se publica la app y se despliegan `build_avisos_cuentas` y `build_historial_tasas`. Prueba: `test_historial_tasas.mjs`.
- **Varios depósitos en un pedido del detal (28/12):** pasan TODAS las fotos al grupo; las saca el nodo "Separar Fotos" de `build_operacion_publicar` (de día) y
  de `build_liberar_noche` (de noche). El monto no se suma si son monedas distintas (`moneda` en cada captura, `build_ia_atencion`). Prueba: `test_varios_depositos.mjs`.
- **Espera y "Listo, recibido!" (detal, 28/12):** si el cliente SOLO saluda se esperan 60 s (`soloSaludo` en `build_debounce_admin`); lo demás, 30 o 100. Si manda el depósito y además pregunta la
  tasa ("taza") o cuándo llega, se le contesta antes de confirmar, y "Listo, recibido!" solo sale con el pedido completo ("Revisar Operacion" y "Respuesta Final" de `build_ia_atencion`). Prueba: `test_espera_y_preguntas.mjs`.
- **¿Cayó el depósito? (detal, 28/12):** la operadora reacciona a la FOTO del depósito en TRANSFERIR Y DEPO JK y el bot marca ese comprobante en el chat del cliente: cualquier emoji = ✅; solo la X = ❌ y un mensaje.
  Lo hace `build_operadoras` (20 s por si corrige el emoji); qué comprobante es cada foto (`idFoto` en `grupoMsg:<id>`, 48 h) lo anotan `build_operacion_publicar` y `build_liberar_noche`. Prueba: `test_deposito_cayo.mjs`.
- **Cuenta verificada → VENTAS MAYOR (28/12):** Carolina pide la cuenta por privado y, si ella (o Kelvin ahí) le pone un emoji, esa misma cuenta sale a VENTAS MAYOR, una vez por cuenta y día. Espera 20 s.
  Reglas SOLO en `cuenta_ventas_mayor.js` (su teléfono va como huella: el repo es público); lo copian `build_ia_atencion`, `build_v12` y `build_operadoras`: si cambia, se despliegan los tres. Prueba: `test_cuenta_ventas.mjs`.
- **La X = esa cuenta no sirve, va la siguiente (28/12):** el bot pasa a la que sigue en la hoja dentro del grupo del día (de la última vuelve a la primera), la deja en `monedasJK` como "hoy pasa la..." (los clientes del mayor la reciben), se la manda
  a Carolina y avisa. La hoja y el detal no cambian. La regla vive SOLO en `cuenta_siguiente_jk.js`; la copia `build_operadoras`, junto con el bloque "CUENTAS con ROTACION DIARIA", `disponibilidad_jk.js` y `cuenta_hoy_jk.js`: si cambia alguno, también se despliega. Prueba: `test_cuenta_ventas.mjs`.
- **"Usemos la de ayer" y el orden sin saltarse ninguna (29/12):** Carolina (o Kelvin en ese chat) lo escribe por privado y el bot pone esa como la de hoy del mayor (`pideCuentaPrivadoJK` en `cuenta_hoy_jk.js`, `cuentaPedidaJK` en `cuenta_siguiente_jk.js`). Al otro día toca la que
  tocaba ese día; tras una X, la que viene después de la usada. Se anota SOLO en `turno_cuentas_jk.js` (Redis `turnoCuentasJK`, por fecha, sin vencer) y lo aplica el bloque "CUENTAS con ROTACION DIARIA": si cambia, se despliegan `build_ia_atencion`, `build_mayor`,
  `build_avisos_cuentas`, `build_operadoras` y `build_poner_cuenta_hoy` (y `build_v12` si cambia cómo se entiende). Viernes a domingo, por privado solo Guayaquil o Pichincha. Prueba: `test_cuenta_ventas.mjs`.
- **Un día cerrado no gasta turno de cuenta (29/12):** "la de ayer" es la del último día trabajado. La regla vive SOLO en `cierres_jk.js` (va dentro del bloque "CUENTAS con ROTACION DIARIA"); su lista la escribe sola `scripts/anotar_cierres.mjs` al construir,
  desde `horario_jk.js`: no editarla ni borrar los cierres pasados. Si cambia, se despliegan los 5 que copian el bloque. Prueba: `test_cuentas_dias_cerrados.mjs`.
- **"Usemos la cuenta de ayer" en el grupo de órdenes (29/12):** se entiende en `pideAyerOrdenesJK` (`cuenta_hoy_jk.js`; "pásame la de ayer" no: eso es pedir verla) y la pone "Armar Respuesta" de `build_avisos_cuentas`, igual que "hoy pasa la...". Solo usa la que
  quedó anotada el último día trabajado; si no hay ninguna o está en NO, pregunta. Si ya es la de hoy, solo la confirma. Prueba: `test_cuenta_ayer_y_cerrado.mjs`.
- **Día cerrado y Carolina (29/12):** un día sin atención en `horario_jk.js` (no por la hora) el bot no le da la cuenta por privado ni su emoji la manda a VENTAS MAYOR, salvo la que Kelvin puso ese día. Regla SOLO en `cuenta_ventas_mayor.js` (`dichasHoyJK`, `sinCuentasCerradoJK`); la aplican
  "Respuesta Final" de `build_ia_atencion` y "Decidir Cuenta Verificada" de `build_operadoras`. Los demás clientes reciben la cuenta igual. Prueba: `test_cuenta_ayer_y_cerrado.mjs`.
- **La frase obligatoria en el voucher (detal, bancos de Ecuador, 29/12):** "Contactanos al 0961230380" (se acepta "Contactame"). Papel de depósito en efectivo sin la frase = el pedido se FRENA (`falta_frase` en "Revisar Operacion") hasta que mande la foto
  escrita; a los 15 min avisa en "Notificaciones Clientes" (modo `frase` de `build_vigilar_monto`). Transferencia por la app sin la frase = pasa con un aviso, más fuerte si reincide. Papel que no se lee = pasa con una nota en el grupo. Todo vive SOLO en
  `frase_voucher_jk.js`; si cambia, se despliegan `build_media`, `build_ia_atencion`, `build_vigilar_monto`, `build_operacion_publicar` y `build_liberar_noche`. Prueba: `test_frase_voucher.mjs`.
- **Cuenta borrada o corregida (detal, 30/12):** si el cliente borra un mensaje en su chat privado, `build_v12` lo pasa (salida `borrado`) a `build_operadoras`, que anota `borrado:<id>` en Redis; `build_debounce_admin` y
  `build_ia_atencion` ya no usan ese mensaje. Si la cuenta ya había pasado y no se ha pagado: aviso "no pagar todavía" en su grupo y marca `op.corregir` con la fila; lo que mande sale como DATOS CORREGIDOS (de noche solo cambia
  la fila). Si manda otra cuenta en menos de 30 min sin borrar, se le pregunta si es para corregir (`pregCorrige`, "Revisar Operacion"). Si ya se pagó, no se pasa: lo ve un asesor. También `build_operacion_publicar` y `build_liberar_noche`. Prueba: `test_cuenta_borrada.mjs`.
- **Transferencias del detal que salen por el mayor (30/12):** el dinero sale SOLO en el grupo del país (también ZELLE), con "🟡 BS NUEVO · DETAL (NO ANOTAR EN MAYOR)"; en transferir queda una copia de constancia y la foto del depósito dice por dónde sale. Redis enlaza
  los dos mensajes (`copia` / `constancia` en `grupoMsg:<id>`, 48 h). El capture que citan en uno vuelve al otro y al cliente, una sola vez. Si llega sin citar y coincide con una cuenta del detal pendiente ahí, a los 2 min pide que lo citen; nunca adivina. Textos y reglas SOLO en `detal_por_mayor_jk.js`
  (lo copian `build_operacion_publicar`, `build_liberar_noche` y `build_operadoras`); a qué grupo va cada cuenta, en `detal_paises.js` (además `build_ia_atencion`). Prueba: `test_detal_por_mayor.mjs` (con `--ver` muestra los mensajes).
- **El pedido llegó y hoy no hay esa moneda (detal, 31/12):** si el país de la cuenta está en "No", "Solo recibir" o dijeron "no hay", al cliente se le dice "En este momento no tenemos bolívares. Apenas actualicemos la tasa te informamos..." (sin el sticker de aprobado),
  el pedido va igual al grupo con "⏳ No hay..." arriba y queda marcado (`cuentas[0].esperaMoneda` en Supabase). Al decir "si hay bs" en el grupo de órdenes, `build_avisos_cuentas` quita la marca, le escribe al cliente (una sola vez, si no se ha pagado), deja "✅ Ya hay..." en el grupo del pedido y dice a quién le avisó;
  "solo al mayor" no avisa. Si cambian la hoja a mano, lo ve el reloj "Cada 5 Minutos" del mismo `build_avisos_cuentas` (solo abierto y si alguien espera); "ya no hay por hoy" manda sobre la hoja. Todo vive SOLO en `espera_moneda_jk.js`; si cambia, se despliegan `build_ia_atencion`, `build_operacion_publicar`, `build_liberar_noche` y `build_avisos_cuentas`. Prueba: `test_espera_moneda.mjs`.
- **Que la IA no diga "no hay" cuando sí hay (detal, 31/12):** la IA recibe también lo que SÍ hay hoy (`siHayHoy`) y, si aun así lo niega (repite lo que dijo más temprano), "Respuesta Final" lo cambia por "Sí, ya tenemos bolívares 🙌...". No toca el efectivo, ni los países en "Solo envío" / "Solo recibir".
  Vive SOLO en `si_hay_jk.js` (con las monedas de `disponibilidad_jk.js`); si cambia, se despliega `build_ia_atencion`. Prueba: `test_si_hay_ia.mjs`.
- **El efectivo de Venezuela por ciudad (detal, 31/12):** cada ciudad es una fila de la hoja; qué fila le toca a cada lugar vive SOLO en `efectivo_ciudad_jk.js` (las ciudades por estado, en `ESTADO_DE_CIUDAD` de `build_mayor.ps1`). Si en esa ciudad no hay, el aviso, la nota y el "ya hay" son
  solo de esa ciudad (marca `EFECTIVO|Mérida` con sus filas); si el pedido no dice la ciudad, se pregunta antes de pasarlo (`ciudadPregunta`, "Revisar Operacion"). Una ciudad que no está en la hoja pasa normal. Si cambia, se despliegan `build_ia_atencion` y `build_avisos_cuentas`. Prueba: `test_espera_moneda.mjs`.
- **Cliente del mayor que cambia de número (31/12):** si en su grupo escribe un número no registrado con el MISMO nombre de WhatsApp que el cliente (o su operador) de ese grupo, el bot lo agrega a `grupos_mayor` (los de antes quedan), atiende ese mensaje y avisa una vez en
  "Notificaciones Clientes". Con otro nombre (o uno vacío, genérico, de un nombre de pila solo o repetido) no lo atiende: solo un aviso por número y grupo. Los grupos de proveedores no entran. Si Kelvin quita el número, no se vuelve a agregar (Redis `numAgregado:`). Vive SOLO en
  `cambio_numero_jk.js` (nodos 1.1 a 1.12 de `build_mayor`); los demás workflows leen la misma tabla. Prueba: `test_cambio_numero.mjs`.
- **Capture confirmado (mayor, 31/12):** cuando el equipo marca con un emoji en "Captures USDT" un capture (o un pago por escrito) que pasó el bot, al minuto el bot marca ese mismo mensaje en el grupo del cliente: cualquier emoji = ✅, solo la X = ❌. Si cambian el emoji, cambia la marca; si lo quitan, se quita.
  El saldo sigue a esa misma marca: la X RESTA el pago y, si la cambian o la quitan, lo vuelve a sumar; avisa en "Notificaciones Clientes" lo que de verdad quedó. La única verdad es la fila de `movimientos_mayor`: `ok` = sumado, `anulado` + origen `manual` = lo anuló la X,
  `anulado` + origen `bot` = lo anuló "no cayó" (eso la X no lo revive). Cada cambio es un update con condición: nunca leer, calcular y escribir. Va aparte de los RST: Redis `capturaPub:<id>` y `capturaMarcas:<id>` (7 días), nunca en `vigilancia_rst_mayor` ni `mayorPub`. Nodos 2.1 a 2.16 de `build_mayor`. Prueba: `test_capture_confirmado.mjs`.
- **Imagen "SÍ HAY" (app, Estados, detal, 28/12):** qué países salen y cómo se dibuja vive SOLO en `src/imagenSiHay.js` (la pantalla es `src/SiHay.jsx`). Sale lo activo en la hoja ("País activo"), con "Solo envío" / "Solo recibir"
  si así está o si falta una tasa; el efectivo de Venezuela va una sola vez. Lleva de marca de agua el logo completo de Kelvin: el camión entero, no solo el círculo. Se publica con la app. Prueba: `test_si_hay.mjs`.
- **Antes de desplegar:** comparar lo vivo en n8n con el código; a veces otra sesión ya subió algo más nuevo.
