// ===== TRANSFERENCIAS DEL DETAL QUE SALEN POR UN GRUPO DEL MAYOR (30/12, Kelvin) =====
// UNICO sitio: detal_por_mayor_jk.js. Lo copian build_operacion_publicar, build_liberar_noche y build_operadoras.
// El dinero sale SOLO en el grupo del pais. En transferir queda una copia de constancia. Los dos mensajes se enlazan en Redis:
//   grupoMsg:<mensaje del pais>  -> { ..., grupo, pais, copia: <id de la copia> }
//   grupoMsg:<copia>             -> lo mismo, con constancia: true y publicacion: <mensaje del pais>
const TRANSFERIR_JK = '593961230380-1601657528@g.us';
const BANDERA_PAIS_JK = { colombia: '🇨🇴', peru: '🇵🇪', chile: '🇨🇱', argentina: '🇦🇷', brasil: '🇧🇷', mexico: '🇲🇽', panama: '🇵🇦', paraguay: '🇵🇾', cuba: '🇨🇺', zelle: '🇺🇸' };
const banderaPaisJK = p => BANDERA_PAIS_JK[String(p || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()] || '🌎';
// Debajo del nombre, en la foto del deposito: un renglon por cada pais (o caja) que sale por el mayor.
const salePorMayorJK = paises => (paises || []).filter((p, i, a) => p && a.indexOf(p) === i).map(p => '\n' + banderaPaisJK(p) + ' ' + p + ' · sale por el Mayor').join('');
const TITULO_PAIS_JK = '🟡 BS NUEVO · DETAL (NO ANOTAR EN MAYOR)';
const tituloCopiaJK = pais => '🟡 SALE POR MAYOR' + (pais ? ' · ' + String(pais).toUpperCase() : '') + ' (no transferir aquí)';
// "NOMBRE / (vacio) / datos" (textoPais de detal_paises.js) -> el mensaje del grupo del pais.
function textoGrupoPaisJK(textoPais, nombre){
  const t = String(textoPais || ''), i = t.indexOf('\n\n');
  return TITULO_PAIS_JK + '\nCliente: ' + String(nombre || 'Cliente').trim() + '\n\n' + (i === -1 ? t : t.slice(i + 2));
}
// La copia de transferir: el mensaje de siempre del detal, con el letrero arriba.
const textoCopiaJK = (textoDetal, pais) => tituloCopiaJK(pais) + '\n' + String(textoDetal || '');
const textoSinConfirmarJK = (texto, pais) => '⚠️ No pude confirmar que esta cuenta salió en el grupo ' + (String(pais || '').toUpperCase() || 'del país') + '. Miren ahí antes de transferir:\n' + texto;
const idMensajeJK = j => (!j || j.error) ? '' : String((j.key && j.key.id) || (j.data && j.data.key && j.data.key.id) || '');
// Lo que se anota en Redis para enlazar los dos mensajes. base: { jid, nombre, idCuenta, idCaptura, publicacion? }
function vinculosJK(idPais, idCopia, base, grupo, pais){
  const v = Object.assign({}, base, { grupo, pais, copia: idCopia });
  return [{ clave: 'grupoMsg:' + idPais, valor: JSON.stringify(v) },
          { clave: 'grupoMsg:' + idCopia, valor: JSON.stringify(Object.assign({}, v, { publicacion: base.publicacion || idPais, pubPais: idPais, constancia: true })) }];
}
// armadas: [{ idPais, base, grupo, pais }] y lo que contesto WhatsApp al mandar cada copia (en el mismo orden).
const enlazarJK = (armadas, respuestas) => [].concat(...(armadas || []).map((a, i) => { const id = idMensajeJK((respuestas || [])[i]); return a && a.idPais && id ? vinculosJK(a.idPais, id, a.base, a.grupo, a.pais) : []; }));
// ---------- cuando vuelve el capture ----------
// p: lo anotado en grupoMsg:<mensaje citado>. Devuelve null si esa cuenta no salio por el grupo de un pais.
// aqui: el grupo donde respondieron; otro: el otro mensaje de datos de la MISMA transferencia (ahi se manda el capture citandolo).
function parejaJK(p, citado){
  if (p && p.pareja) return p.pareja;          // citaron el aviso de "no cuadra": trae la pareja anotada
  if (!p || !p.grupo || !p.copia) return null;
  return { grupo: String(p.grupo), copia: p.constancia ? String(citado) : String(p.copia), pubPais: p.constancia ? String(p.pubPais || p.publicacion || '') : String(citado) };
}
function regresoJK(pareja, jidGrupo, nombre){
  if (!pareja) return null;
  const alPais = 'Enviado al cliente BS NUEVO', alDetal = 'Enviado al cliente ' + nombre, enPais = jidGrupo !== TRANSFERIR_JK;
  return { aqui: enPais ? alPais : alDetal,
           otro: enPais ? { number: TRANSFERIR_JK, citar: pareja.copia, texto: alDetal } : { number: pareja.grupo, citar: pareja.pubPais, texto: alPais } };
}
// ---------- el capture que llego sin citar ----------
const AVISO_SIN_CITAR_JK = '⚠️ Este capture parece de una transferencia del DETAL. Reenvíalo citando los datos, o cita los datos con un punto (.)';
const sinAcentosJK = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
// Las cuentas del detal que siguen sin pagar en ESE grupo (filas de transacciones_detal_por_whatsapp, ultimas 48 h).
function pendientesAhiJK(filas, jidGrupo, nombreGrupo, ahora){
  return (filas || []).filter(r => {
    if (!r || !r.id || r.error || r.estado !== 'en_proceso' || ahora - (Date.parse(r.publicado_en || r.creado) || 0) > 48 * 3600000) return false;
    let cs = r.cuentas; if (typeof cs === 'string') try { cs = JSON.parse(cs); } catch(e){ cs = []; }
    const c = (Array.isArray(cs) ? cs : [])[0] || {};
    return c.grupo ? c.grupo === jidGrupo : (!!c.grupoPais && sinAcentosJK(nombreGrupo).split(/[^a-z]+/).includes(sinAcentosJK(c.grupoPais)));
  });
}
