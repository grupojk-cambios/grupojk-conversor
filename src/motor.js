// ============================================================================
//  MOTOR DE CALCULO — FUENTE UNICA DE VERDAD
// ============================================================================
//  Este archivo es la UNICA copia de las matematicas de tasas y cruces.
//
//  Lo usan DOS consumidores:
//    1) La app (React).  src/constants.js lo re-exporta, asi que los demas
//       archivos lo siguen importando desde 'constants.js' como siempre.
//    2) El bot de WhatsApp (n8n).  build_v12.ps1 lee este archivo, le quita
//       los "export" e INYECTA el texto tal cual dentro de los nodos
//       "Code in JavaScript" y "Calculadora de Conversion".
//
//  POR ESO, REGLAS AL EDITAR ESTE ARCHIVO:
//    - JavaScript puro. NADA de import.meta, window, document, fetch ni React.
//    - Sin imports de otros archivos (se inyecta suelto, no habria de donde).
//    - Cada funcion declarada como "export function" en el margen izquierdo
//       (asi la encuentra el inyector del build).
//
//  Si lo cambias: corre "npm run verificar-motor" (compara app vs bot y
//  falla si se despegan) y vuelve a desplegar el bot para que lo reciba.
//
//  Historia: antes habia 3 copias de esto (app + 2 nodos del bot). Se
//  despegaron y el bot regalaba plata: daba 101 USD por 100 EUR a Zelle
//  cuando lo correcto eran 95.04, porque forzaba paridad 1:1 y se comia el
//  margen del destino. De ahi viene este archivo.
// ============================================================================

/**
 * Verifica si un país tiene Tasa VIP configurada (solo aplica en Detal).
 */
export function tieneTasaVIP(pais) {
  if (!pais) return false;
  return pais.margenEnvioVIP !== undefined && pais.margenEnvioVIP !== null && !isNaN(parseFloat(pais.margenEnvioVIP));
}

/**
 * Comisión fija en USD para Tasa VIP (por defecto $1 si tiene VIP y no se especificó comisión).
 */
export function obtenerComisionVIP(pais) {
  if (!pais) return 1;
  if (pais.comisionVIP !== undefined && pais.comisionVIP !== null && !isNaN(parseFloat(pais.comisionVIP))) {
    return Math.max(parseFloat(pais.comisionVIP), 0);
  }
  return 1;
}

/**
 * Tasa de Envío VIP (solo Detal): usa margenEnvioVIP en lugar de margenEnvio.
 * Retorna 0 si el país no tiene margenEnvioVIP configurado.
 */
export function calcularTasaEnvioVIP(pais) {
  if (!tieneTasaVIP(pais)) return 0;
  const rawProveedor = pais.tasaProveedorEnvio !== undefined ? pais.tasaProveedorEnvio : (pais.tasaProveedor || 0);
  const tProveedor = parseFloat(rawProveedor) || 0;
  if (tProveedor === 0) return 0;
  const margenVIP = parseFloat(pais.margenEnvioVIP) || 0;
  return tProveedor * (1 - margenVIP / 100);
}

/**
 * Verifica si un país tiene Tasa Mayor X RST configurada (Columna Q).
 */
export function tieneTasaMayorRST(pais) {
  if (!pais) return false;
  return pais.margenMayorRST !== undefined && pais.margenMayorRST !== null && !isNaN(parseFloat(pais.margenMayorRST));
}

/**
 * Verifica si un país tiene Tasa Mayor $1,000+ configurada (Columna R).
 */
export function tieneTasaMayorVolumen(pais) {
  if (!pais) return false;
  return pais.margenMayorVolumen !== undefined && pais.margenMayorVolumen !== null && !isNaN(parseFloat(pais.margenMayorVolumen));
}

/**
 * Tasa de Envío Mayor X RST (solo Mayor). Retorna 0 si no está configurada.
 */
export function calcularTasaEnvioMayorRST(pais) {
  if (!tieneTasaMayorRST(pais)) return 0;
  const rawProveedor = pais.tasaProveedorEnvio !== undefined ? pais.tasaProveedorEnvio : (pais.tasaProveedor || 0);
  const tProveedor = parseFloat(rawProveedor) || 0;
  if (tProveedor === 0) return 0;
  const margen = parseFloat(pais.margenMayorRST) || 0;
  return tProveedor * (1 - margen / 100);
}

/**
 * Tasa de Envío Mayor $1,000+ (solo Mayor). Retorna 0 si no está configurada.
 */
export function calcularTasaEnvioMayorVolumen(pais) {
  if (!tieneTasaMayorVolumen(pais)) return 0;
  const rawProveedor = pais.tasaProveedorEnvio !== undefined ? pais.tasaProveedorEnvio : (pais.tasaProveedor || 0);
  const tProveedor = parseFloat(rawProveedor) || 0;
  if (tProveedor === 0) return 0;
  const margen = parseFloat(pais.margenMayorVolumen) || 0;
  return tProveedor * (1 - margen / 100);
}

/**
 * Tasa de Envío (cuando el sistema vende USD y entrega esta moneda).
 * Se RESTA el margen al proveedor.
 */
export function calcularTasaEnvio(pais, modo = 'detal') {
  const rawProveedor = pais.tasaProveedorEnvio !== undefined ? pais.tasaProveedorEnvio : (pais.tasaProveedor || 0)
  const tProveedor = parseFloat(rawProveedor) || 0;

  if (tProveedor === 0) return 0
  // Eliminamos el retorno forzado de 1 para USD para permitir ver la "Tasa Real" con margen

  let rawMargen;
  if (modo === 'vip' && tieneTasaVIP(pais)) {
    rawMargen = pais.margenEnvioVIP;
  } else if (modo === 'mayor_rst' && tieneTasaMayorRST(pais)) {
    rawMargen = pais.margenMayorRST;
  } else if (modo === 'mayor_volumen' && tieneTasaMayorVolumen(pais)) {
    rawMargen = pais.margenMayorVolumen;
  } else if ((modo === 'mayor' || modo === 'mayor_rst' || modo === 'mayor_volumen') && pais.margenEnvioMayor !== undefined && pais.margenEnvioMayor !== null && !isNaN(parseFloat(pais.margenEnvioMayor))) {
    rawMargen = pais.margenEnvioMayor;
  } else {
    rawMargen = pais.margenEnvio !== undefined ? pais.margenEnvio : (pais.margen || 0);
  }
  const margen = parseFloat(rawMargen) || 0;
  return tProveedor * (1 - margen / 100)
}

/**
 * Tasa de Recibo / Inversa (cuando el sistema recibe esta moneda y entrega USD).
 * Se SUMA el margen al proveedor.
 */
export function calcularTasaRecibo(pais, modo = 'detal') {
  const rawProveedor = pais.tasaProveedorRecibo !== undefined ? pais.tasaProveedorRecibo : (pais.tasaProveedor || 0)
  const tProveedor = parseFloat(rawProveedor) || 0;

  if (tProveedor === 0) return 0
  // Eliminamos el retorno forzado de 1 para USD para permitir ver la "Tasa Real" con margen

  const esModoMayor = modo === 'mayor' || modo === 'mayor_rst' || modo === 'mayor_volumen';
  let rawMargen;
  if (esModoMayor && pais.margenReciboMayor !== undefined && pais.margenReciboMayor !== null && !isNaN(parseFloat(pais.margenReciboMayor))) {
    rawMargen = pais.margenReciboMayor;
  } else {
    rawMargen = pais.margenRecibo !== undefined ? pais.margenRecibo : (pais.margen || 0);
  }
  const margen = parseFloat(rawMargen) || 0;
  return tProveedor * (1 + margen / 100)
}

/**
 * Calculo normal para mostrar la "Tasa Pública" general (que suele ser la de envío)
 */
export function calcularTasaPublica(pais, modo = 'detal') {
  return calcularTasaEnvio(pais, modo)
}

/**
 * Ecuador es la base USD de referencia del operador: nunca lleva margen.
 * Se reconoce por id (como lo arma la app) O por nombre (como lo arma el bot,
 * que lee el CSV y no maneja ids).
 */
export function esEcuador(p) {
  if (!p) return false;
  return p.id === 9 || (p.nombre || '').toLowerCase() === 'ecuador';
}

export function isCajaDolar(p) {
  if (!p) return false;
  const nom = (p.nombre || '').toLowerCase();
  return ['USD', 'USDT', 'EC', 'US', 'PA'].includes(p.codigo) || [9, 11, 18].includes(p.id) || nom.includes('usdt') || nom.includes('zelle') || nom.includes('efectivo ven');
}

/**
 * PAIS ACTIVO (Kelvin, 23/12): columna "País activo" de la hoja de tasas. Devuelve '' (sí, o vacía: normal), 'no', 'envio' (solo se
 * manda hacia allá) o 'recibo' (solo se recibe desde allá). Lo que no se entienda cuenta como activo.
 */
export function estadoActivo(valor) {
  const t = String(valor || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
  if (/^(no\b|inactiv|desactiv|apagad|false|falso)/.test(t)) return 'no';
  if (/^(solo|solamente|unicamente)\b/.test(t)) {
    if (/\benvi/.test(t) && !/\brecib/.test(t)) return 'envio';
    if (/\brecib/.test(t) && !/\benvi/.test(t)) return 'recibo';
  }
  return '';
}

/** ¿Se puede MANDAR dinero a ese país? */
export function seEnvia(pais) {
  return !pais || (pais.activo !== 'no' && pais.activo !== 'recibo');
}

/** ¿Se puede RECIBIR dinero desde ese país? */
export function seRecibe(pais) {
  return !pais || (pais.activo !== 'no' && pais.activo !== 'envio');
}

/**
 * CRUCES ESPECIALES (Kelvin, 23/12): columna "Cruces especiales" de la hoja de tasas, en la fila de lo que se RECIBE.
 * La celda dice hacia donde y el % TOTAL que se cobra: "Efectivo Venezuela 12; Bolivares 10". En ese cruce ya no se suman
 * los margenes de los dos lados. Solo tarifa DETAL y solo cuando se recibe en caja dolar. Celda vacia = todo como siempre.
 * Devuelve el % o null. Un % de 0, o de 50 o mas, se toma como error de dedo y se ignora (se cobra lo normal).
 */
export function porcentajeCruceEspecial(origen, destino, modo = 'detal') {
  if (modo !== 'detal' || !origen || !destino || !origen.crucesEspeciales || !isCajaDolar(origen)) return null;
  const limpiar = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  const nombre = limpiar(destino.nombre);
  if (!nombre) return null;
  const esEfectivo = nombre.includes('efectivo venezuela');
  let general = null;
  const partes = String(origen.crucesEspeciales).matchAll(/([^\d;]+?)\s*(\d+(?:[.,]\d+)?)\s*%?/g);
  for (const m of partes) {
    const pct = parseFloat(m[2].replace(',', '.'));
    if (!(pct > 0 && pct < 50)) continue;
    let hacia = limpiar(m[1]);
    if (/^(bs|bolivar|bolivares)$/.test(hacia)) hacia = 'venezuela';
    // Una ciudad puntual ("Caracas-Efectivo Venezuela 9") manda sobre "Efectivo Venezuela", que vale para todas.
    if (hacia === nombre) return pct;
    if (esEfectivo && hacia === 'efectivo venezuela') general = pct;
  }
  return general;
}

/**
 * Cerebro maestro de Tasas para cruces limpios y factores dinámicos.
 */
export function obtenerTasasProcesadas(paisOrigen, paisDestino, paises, modo = 'detal') {
  // El bot de n8n arma sus paises desde el CSV y NO les pone id. Sin el guard de
  // "p.id !== undefined", find() casaria undefined===undefined y devolveria SIEMPRE
  // el primer pais de la lista. Con el guard, el bot cae limpio al pais que le pasaron.
  const lista = paises || []
  const origen = lista.find(p => p.id !== undefined && p.id === paisOrigen.id) || paisOrigen
  const destino = lista.find(p => p.id !== undefined && p.id === paisDestino.id) || paisDestino

  let tasaOrigenParaDolares = calcularTasaRecibo(origen, modo)
  let tasaDestinoDesdeDolares = calcularTasaEnvio(destino, modo)

  // Cruce con % total puesto a mano en la hoja: manda sobre la suma de margenes.
  const pctEspecial = porcentajeCruceEspecial(origen, destino, modo)
  if (pctEspecial !== null) {
    const rawBase = destino.tasaProveedorEnvio !== undefined ? destino.tasaProveedorEnvio : (destino.tasaProveedor || 0)
    const base = isCajaDolar(destino) ? 1 : (parseFloat(rawBase) || 0)
    return { tasaOrigenParaDolares: 1, tasaDestinoDesdeDolares: base * (1 - pctEspecial / 100), origen, destino }
  }

  // LOGICA DE FACTORES ESPECIALES POR PAÍS (Factores base dinámicos aparte de USD)
  const BASES_ESPECIALES = ['EUR', 'USDT', 'GBP', 'EU']
  // MONEDAS_FUERTES: el usuario las configura como "USD por 1 EUR" (ej: 1.09 = 1 EUR vale 1.09 USD)
  // La matemática debe MULTIPLICAR, no dividir. Se logra invirtiendo la tasa.
  const MONEDAS_FUERTES = ['EUR', 'GBP', 'EU']
  let factorAplicado = false;

  // Factor especial por país (Factor EUR / Factor USDT configurado en Google Sheets)
  // Solo aplica para EUR/GBP → monedas locales (no Caja Dólar) donde el usuario configuró un factor
  if (BASES_ESPECIALES.includes(origen.codigo) && !isCajaDolar(destino) && !BASES_ESPECIALES.includes(destino.codigo)) {
    const factorClave = `factor${origen.codigo}`;
    const factorValor = parseFloat(destino[factorClave]);
    if (factorValor > 0 && !isNaN(factorValor)) {
      tasaOrigenParaDolares = 1 / factorValor;
      factorAplicado = true;
    }
  }
  else if (!BASES_ESPECIALES.includes(origen.codigo) && !isCajaDolar(origen) && BASES_ESPECIALES.includes(destino.codigo)) {
    const factorClave = `factor${destino.codigo}`;
    const factorValor = parseFloat(origen[factorClave]);
    if (factorValor > 0 && !isNaN(factorValor)) {
      tasaDestinoDesdeDolares = 1 / factorValor;
      factorAplicado = true;
    }
  }

  if (!factorAplicado) {
    const origFuerte = MONEDAS_FUERTES.includes(origen.codigo)
    // (No hace falta un "destFuerte": ver el comentario de abajo — para entregar
    //  Euros, calcularTasaEnvio ya hizo tBase * (1 - mD/100) y no se invierte.)
    const origDolar = isCajaDolar(origen)
    const destDolar = isCajaDolar(destino)

    const esModoMayor = modo === 'mayor' || modo === 'mayor_rst' || modo === 'mayor_volumen';

    if (origFuerte) {
      // Para Monedas Fuertes (EUR, GBP) como origen:
      // Al recibir Euros, el margen descuenta al cliente: montoEUR * tBase * (1 - mO / 100)
      let mO = (esModoMayor && origen.margenReciboMayor !== undefined && origen.margenReciboMayor !== null && !isNaN(parseFloat(origen.margenReciboMayor)))
        ? parseFloat(origen.margenReciboMayor)
        : (parseFloat(origen.margenRecibo) || 0);
      const rawBaseO = origen.tasaProveedorRecibo !== undefined ? origen.tasaProveedorRecibo : (origen.tasaProveedor || 1);
      const tBaseO = parseFloat(rawBaseO) || 1;
      const factorEurNeto = Math.max(tBaseO * (1 - mO / 100), 0.00001);
      tasaOrigenParaDolares = 1 / factorEurNeto;
    }
    // Para destFuerte (entregar Euros), calcularTasaEnvio ya calcula tBase * (1 - mD / 100).
    // Con base 1 y margen 20%, da 0.80 directo (500 USD * 0.80 = 400 EUR). NO SE INVIERTE.

    if (origDolar && destDolar) {
      // CAJA DÓLAR A CAJA DÓLAR ($ a $) (USDT, Zelle, Efectivo Venezuela, Ecuador, Panamá):
      // Suma directa de márgenes: margenRecibo(origen) + margenEnvio(destino).
      // Se suman directamente los porcentajes (ej: Zelle 5% + Ecuador 1% = 6%; Zelle 5% + USDT 5% = 10%).
      // Ecuador sí suma su comisión cuando se envía o recibe entre cajas dólar.
      let mO = (esModoMayor && origen.margenReciboMayor !== undefined && origen.margenReciboMayor !== null && !isNaN(parseFloat(origen.margenReciboMayor)))
        ? parseFloat(origen.margenReciboMayor)
        : (parseFloat(origen.margenRecibo) || 0);
      let mD = (modo === 'vip' && tieneTasaVIP(destino))
        ? parseFloat(destino.margenEnvioVIP)
        : (modo === 'mayor_rst' && tieneTasaMayorRST(destino))
          ? parseFloat(destino.margenMayorRST)
          : (modo === 'mayor_volumen' && tieneTasaMayorVolumen(destino))
            ? parseFloat(destino.margenMayorVolumen)
            : (esModoMayor && destino.margenEnvioMayor !== undefined && destino.margenEnvioMayor !== null && !isNaN(parseFloat(destino.margenEnvioMayor)))
              ? parseFloat(destino.margenEnvioMayor)
              : (parseFloat(destino.margenEnvio) || 0);

      const mTotal = mO + mD;
      tasaOrigenParaDolares = 1;
      tasaDestinoDesdeDolares = Math.max(1 * (1 - mTotal / 100), 0.00001);
    } else {
      if (origDolar) {
        // CAJA DÓLAR ORIGEN (USDT, Zelle, Efectivo Venezuela, Ecuador) -> Moneda Local:
        // El margen de recibo (mO) se calcula sobre base 1 fija e independiente.
        // Así puedes anotar tu costo real (ej. 1.01) en Excel para tu sistema contable,
        // y la app descontará el margen limpio sobre 100 (ej: 8% -> 92.00 USD exactos).
        let mO = (esModoMayor && origen.margenReciboMayor !== undefined && origen.margenReciboMayor !== null && !isNaN(parseFloat(origen.margenReciboMayor)))
          ? parseFloat(origen.margenReciboMayor)
          : (parseFloat(origen.margenRecibo) || 0);
        // Si Ecuador es la base de referencia hacia moneda local, se mantiene neutro (base limpia para la pizarra)
        if (esEcuador(origen)) mO = 0;

        // Base 1 fija para el cálculo público del margen
        const factorDolarNeto = Math.max(1 * (1 - mO / 100), 0.00001);
        tasaOrigenParaDolares = 1 / factorDolarNeto;
      }

      if (destDolar) {
        // Moneda Local -> CAJA DÓLAR DESTINO (USDT, Zelle, Efectivo Venezuela, Ecuador):
        // Al entregar, el margen de envío (mD) se calcula sobre base 1 fija:
        // Si el margen es 7%, entrega 93.00 USDT exactos (100 * 0.93 = 93.00).
        let mD = (modo === 'vip' && tieneTasaVIP(destino))
          ? parseFloat(destino.margenEnvioVIP)
          : (modo === 'mayor_rst' && tieneTasaMayorRST(destino))
            ? parseFloat(destino.margenMayorRST)
            : (modo === 'mayor_volumen' && tieneTasaMayorVolumen(destino))
              ? parseFloat(destino.margenMayorVolumen)
              : (esModoMayor && destino.margenEnvioMayor !== undefined && destino.margenEnvioMayor !== null && !isNaN(parseFloat(destino.margenEnvioMayor)))
                ? parseFloat(destino.margenEnvioMayor)
                : (parseFloat(destino.margenEnvio) || 0);

        tasaDestinoDesdeDolares = 1 * (1 - mD / 100);
      }
    }
  }

  if (tasaOrigenParaDolares === 0) tasaOrigenParaDolares = 1; // Seguridad matemática

  return { tasaOrigenParaDolares, tasaDestinoDesdeDolares, origen, destino }
}

/**
 * Calcula la conversión IDEAL hacia delante.
 */
export function calcularConversion(paisOrigen, paisDestino, monto, paises, modo = 'detal') {
  const { tasaOrigenParaDolares, tasaDestinoDesdeDolares } = obtenerTasasProcesadas(paisOrigen, paisDestino, paises, modo)
  const montoEnDolares = monto / tasaOrigenParaDolares
  return montoEnDolares * tasaDestinoDesdeDolares
}

/**
 * Calcula la conversión a la INVERSA (Cuanto necesito origen para que llegue exacto a destino)
 */
export function calcularConversionInversa(paisOrigen, paisDestino, montoRecibir, paises, modo = 'detal') {
  const { tasaOrigenParaDolares, tasaDestinoDesdeDolares, origen, destino } = obtenerTasasProcesadas(paisOrigen, paisDestino, paises, modo)
  if (tasaDestinoDesdeDolares === 0) return 0;

  // Matemática Aditiva para el reverso SOLO en cruces Caja Dólar -> Caja Dólar ($ a $, ej: 100 con 2% -> 102).
  // En monedas locales (COP -> VES, USD -> VES, etc.) siempre se usa la inversa exacta para que escribir arriba o abajo cuadre al centavo.
  if (isCajaDolar(origen) && isCajaDolar(destino) && tasaDestinoDesdeDolares < 1) {
    const margenTotalDecimal = 1 - tasaDestinoDesdeDolares;
    return montoRecibir * (1 + margenTotalDecimal) * tasaOrigenParaDolares;
  }

  const montoEnDolares = montoRecibir / tasaDestinoDesdeDolares
  return montoEnDolares * tasaOrigenParaDolares
}

/**
 * Conversión VIP hacia adelante (solo Detal: cotiza sobre el monto completo; la comisión fija VIP se suma aparte al depositar).
 */
export function calcularConversionVIP(paisOrigen, paisDestino, monto, paises) {
  const { tasaOrigenParaDolares, tasaDestinoDesdeDolares } = obtenerTasasProcesadas(paisOrigen, paisDestino, paises, 'vip')
  const montoEnDolares = monto / tasaOrigenParaDolares
  return montoEnDolares * tasaDestinoDesdeDolares
}

/**
 * Conversión VIP a la inversa (solo Detal: devuelve el monto a cambiar; la comisión fija VIP se suma aparte al depositar).
 */
export function calcularConversionInversaVIP(paisOrigen, paisDestino, montoRecibir, paises) {
  const { tasaOrigenParaDolares, tasaDestinoDesdeDolares } = obtenerTasasProcesadas(paisOrigen, paisDestino, paises, 'vip')
  if (tasaDestinoDesdeDolares === 0) return 0;
  const montoNetoUSD = montoRecibir / tasaDestinoDesdeDolares
  return montoNetoUSD * tasaOrigenParaDolares
}
