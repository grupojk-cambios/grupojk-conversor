// ===== RESPUESTAS AL CLIENTE EN SU GRUPO (Kelvin, 21/12: "que el bot vaya contestando cotizaciones y algunas preguntas a los grupos") =====
// UNICO sitio: mayor_respuestas.js (lo copia build_mayor.ps1 en "Decidir Publicacion"). Tasas y cotizaciones con el MISMO motor de la app;
// si hay moneda, solo lo que el equipo dijo HOY en avisos (disponibilidad_jk.js); la cuenta del dia, la misma del bot del detal.
const BANDERA_TASA = { Venezuela: '🇻🇪', Colombia: '🇨🇴', 'Perú': '🇵🇪', Chile: '🇨🇱', Argentina: '🇦🇷', Brasil: '🇧🇷', Bolivia: '🇧🇴', Uruguay: '🇺🇾', Paraguay: '🇵🇾', 'México': '🇲🇽', Ecuador: '🇪🇨', Europa: '🇪🇺', BINANCE: '🔶', ZELLE: '💵' };
const fmtMil = v => {
  const r = v >= 100 ? (Math.round(v * 100) / 100) : (Math.round(v * 1000) / 1000);
  const [ent, dec] = String(r).split('.');
  const entFmt = ent.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return dec ? (entFmt + ',' + dec) : entFmt;
};
// (22/12) lo que QUEDA: al limite anotado se le restan los pedidos que van en los grupos de ese pais (saldo_moneda.js).
// (23/12) + la columna "País activo" de la hoja. Cuando piden la cuenta, "Leer Tasas" baja la de CUENTAS: ahi viene de "Leer Paises Activos".
const ACTIVOS_HOJA = (() => { const de = n => { try { return activosDeHojaJK($(n).first().json.data); } catch(e){ return []; } }; const a = de('Leer Paises Activos'); return a.length ? a : de('Leer Tasas'); })();
// (26/12) "si hay bs solo al detal": aqui vale lo del MAYOR. MONEDAS_AMBOS (lo de los dos lados) es solo para avisar que se agoto.
const leerDichas = lado => conHojaJK((() => { try { return monedasDeHoy($('Redis Leer Monedas').first().json.monedas, Date.now(), lado); } catch(e){ return {}; } })(), ACTIVOS_HOJA);
const MONEDAS_DICHAS = leerDichas('mayor'), MONEDAS_AMBOS = leerDichas();
const FILAS_MONEDA = (() => { try { return $('Pedidos de Moneda').all().map(i => i.json); } catch(e){ return []; } })();
const CSV_MONEDA = (() => { try { return String($('Leer Tasas').first().json.data || ''); } catch(e){ return ''; } })();
const MONEDAS_HOY = (() => { try { return monedasConSaldoJK(MONEDAS_DICHAS, FILAS_MONEDA, CSV_MONEDA); } catch(e){ return MONEDAS_DICHAS; } })();
// El precio (y, si dio un monto, la cuenta hecha) de UN destino. ok = false: no hay precio en la hoja, no se le manda al cliente.
function textoTasaMayor(destino, m){
  const esCaja = destino === 'BINANCE' || destino === 'ZELLE' || destino === 'ECUADOR';
  const pHoja = esCaja ? paisDeLaHoja(destino) : filaDeLaHoja(destino);
  if (!pHoja) return { ok: false, texto: '⚠️ No encontré tasa vigente para ' + destino + ' en la hoja.' };
  const tRst = calcularTasaEnvio(pHoja, 'mayor_rst'), tCta = calcularTasaEnvio(pHoja, 'mayor');
  const tVol = tieneTasaMayorVolumen(pHoja) ? calcularTasaEnvio(pHoja, 'mayor_volumen') : 0;
  const cod = pHoja.codigo || '';
  const lineasT = [(BANDERA_TASA[destino] || '🌎') + ' *Tasa Mayor — ' + (destino === 'BINANCE' ? 'USDT' : destino === 'ZELLE' ? 'Zelle' : destino) + '*'];
  const pct = t => Math.round((1 - t) * 10000) / 100;
  const ver = esCaja ? (t => fmt2(pct(t)) + '%') : (t => fmtMil(t) + (cod ? ' ' + cod : ''));
  const iguales = (a, b) => esCaja ? Math.abs(pct(a) - pct(b)) < 0.01 : Math.abs(a - b) < 0.0005;
  if (tRst > 0 && tCta > 0 && iguales(tRst, tCta)) lineasT.push('• RST / Cuenta: *' + ver(tRst) + '*' + (esCaja ? '' : ' por dólar'));
  else {
    if (tRst > 0) lineasT.push('• RST: *' + ver(tRst) + '*');
    if (tCta > 0) lineasT.push('• Por cuenta: *' + ver(tCta) + '*');
  }
  if (tVol > 0 && !iguales(tVol, tRst)) lineasT.push('• $1.000+ (un solo pedido): *' + ver(tVol) + '*');
  const ok = lineasT.length > 1;
  const tc = tasaCerradaActiva(destino, 0);
  if (tc) lineasT.push('🔒 Tienes tasa cerrada activa: *' + (tc.pct !== null && tc.pct !== undefined ? fmt2(tc.pct) + '%' : fmtMil(tc.tasa)) + '* (hasta las ' + hora12Ec(tc.vence_en) + ').');
  // ---------- la cuenta con su monto ("¿cuánto son 200$ en bolívares?") ----------
  let conMonto = false;
  if (ok && m && !tc){
    const local = m.moneda === 'LOCAL';
    const dolares = t => local ? m.monto / t : m.monto;                                        // cuantos $ paga
    // Zelle y Ecuador SUMAN el % a lo que se entrega (cobradoDe); lo demas: lo que recibe = lo que paga x la tasa
    const suma = destino === 'ZELLE' || destino === 'ECUADOR';
    const linea = t => suma ? 'paga *' + fmtMil(cobradoDe(destino, m.monto, { pct: pct(t) })) + '$*'
      : local ? 'paga *' + fmtMil(redondear(m.monto / t)) + '$*' : 'recibe *' + fmtMil(redondear(m.monto * t)) + ' ' + (cod || '') + '*';
    if (!(local && esCaja)){
      const cab = (suma || local) ? 'Para que lleguen *' + fmtMil(m.monto) + (local ? ' ' + cod : '$') + '*:' : 'Por *' + fmtMil(m.monto) + '$*:';
      const cuentas = [];
      if (tVol > 0 && tRst > 0 && dolares(tVol) >= 1000) cuentas.push('• En un solo pedido: ' + linea(tVol));
      else if (tRst > 0 && tCta > 0 && iguales(tRst, tCta)) cuentas.push('• ' + linea(tRst));
      else { if (tRst > 0) cuentas.push('• Con RST: ' + linea(tRst)); if (tCta > 0) cuentas.push('• Por cuenta: ' + linea(tCta)); }
      if (cuentas.length){ lineasT.push('', cab, ...cuentas); conMonto = true; }
    }
  }
  return { ok, texto: lineasT.join('\n'), conMonto };
}
// Lo que se pide despues del precio. Si el equipo dijo hoy que NO hay, se dice eso en vez de pedirle el monto.
function cierreTasa(destino, conMonto){
  const st = MONEDAS_HOY[destino];
  if (st && st.e !== 'si') return textoSinMoneda(destino, st);
  if (st && st.solo === 'recibo') return textoNoEnviamos(destino);
  const datosP = destino === 'BINANCE' ? 'su billetera, correo o ID de Binance' : destino === 'ZELLE' ? 'los datos del Zelle' : 'los datos de la cuenta que recibe';
  return conMonto ? 'Si está de acuerdo, envíenos ' + datosP + '.' : '¿Cuánto desea? Envíenos el monto y ' + datosP + '.';
}
const textoSinMoneda = (id, st) => st.e === 'cerrado' ? textoCerrado(id, st) : st.e === 'agotado' ? 'Por hoy ya no hay ' + nombreMonedaJK(id) + ' 🙏' : 'Ahorita no hay ' + nombreMonedaJK(id) + ', estamos esperando moneda 🙏';
// Cuando PREGUNTA si hay (Kelvin, 23/12): "de momento no tenemos, pero sí tendremos; al tener publicamos tasa".
const textoTendremos = (id, st) => st.e === 'agotado' || (st.e === 'cerrado' && !st.pronto) ? textoSinMoneda(id, st) : 'De momento no tenemos ' + nombreMonedaJK(id) + ', pero sí tendremos. Apenas tengamos, publicamos la tasa 🙏';
// "¿hay usdt?": '' = no se sabe (nadie lo ha dicho hoy, o pide mas de lo que hay) -> el bot se calla y contesta el equipo.
function textoDisponibilidad(preg){
  const partes = [];
  for (const id of preg.ids){
    const st = MONEDAS_HOY[id];
    // "¿van a sacar bolívares hoy?" y nadie ha dicho si hay: no se afirma ni que sí ni que no.
    // (sinDecir: solo lo dice la hoja, "Solo envío"; tampoco se sabe si hay)
    const sinSaber = !st || (st.sinDecir && st.solo === 'envio');
    // "cuando tengan bs me avisan" (Kelvin, 23/12): si hoy no hay (o no se sabe), que al tener se publica la tasa.
    if (preg.aviso && (sinSaber || (st.e !== 'si' && (st.e !== 'cerrado' || st.pronto)))){
      partes.push('Claro' + (sinSaber ? ', apenas' : (st.e === 'agotado' ? '. Por hoy ya no hay ' : '. De momento no tenemos ') + nombreMonedaJK(id) + '; apenas') + ' tengamos' + (sinSaber ? ' ' + nombreMonedaJK(id) : '') + ', publicamos la tasa 🙏');
      continue;
    }
    if (sinSaber){ if (preg.futuro) partes.push('Estamos confirmando si hoy tendremos ' + nombreMonedaJK(id) + '. Apenas tengamos, publicamos la tasa 🙏'); continue; }
    if (st.e !== 'si'){ partes.push(textoTendremos(id, st)); continue; }
    if (st.solo === 'recibo'){ partes.push(textoNoEnviamos(id)); continue; }
    if (st.max && preg.monto && preg.monto > st.max) continue;
    const tt = textoTasaMayor(id, preg.cotiza || null);
    partes.push('Sí hay ' + nombreMonedaJK(id) + ' 👍' + (st.solo === 'envio' ? ' (solo para enviar' + (id === 'BINANCE' || id === 'ZELLE' ? '' : ' a ' + lugarMonedaJK(id)) + ')' : '') + (tt.ok ? '\n' + tt.texto : '') + '\n\n' + cierreTasa(id, tt.conMonto));
  }
  return partes.join('\n\n');
}
// "¿hay efectivo en vzla?" (Kelvin, 28/12): al mayor no se le ofrece, aunque el detal tenga; solo el dia que digan "si hay efectivo al mayor".
const textoEfectivoMayor = () => (() => { try { return efectivoMayorHoy($('Redis Leer Monedas').first().json.monedas, Date.now()); } catch(e){ return false; } })()
  ? 'Sí hay efectivo en Venezuela 👍 ¿En qué ciudad y qué monto?' : 'Por ahora no tenemos efectivo en Venezuela 🙏';
// La cuenta MAYOR de ese pais (los que tengan cuenta en la hoja) que toca HOY, una sola por dia: el mismo bloque del bot del detal (rotacion, fin de semana, "Valida solo hoy").
// En este mensaje "Leer Tasas" bajo la hoja de CUENTAS en vez de la de tasas (ver el nodo).
function cuentaHoyDe(pais){
  const modo = 'mayor', memoria = {}, respaldo = {}, HORAS_RESPALDO_CUENTAS = 0, copiaVigente = () => false;
__PARSE_CSV__
__BLOQUE_CUENTAS__
  const c = cuentasBuenas(cuentasCsv) ? cuentas.find(x => normTxt(x.Pais) === pais) : null;
  // (las de Venezuela traen en la hoja "*0.000 Bs*" y "$0.000" para llenarlos a mano: al cliente no le van)
  return c ? String(c.Datos || '').split('\n').filter(l => !/^[\s*_]*(?:bs|\$)?[\s.]*0+[.,]0+\s*(?:bs|\$)?[\s*_]*$/i.test(l)).join('\n').trim() : '';
}
