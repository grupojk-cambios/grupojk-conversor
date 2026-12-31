// ===== EL PEDIDO LLEGO, PERO HOY NO HAY ESA MONEDA (detal, Kelvin, 31/12) =====
// UNICO sitio: espera_moneda_jk.js. Lo copian build_ia_atencion, build_operacion_publicar, build_liberar_noche y build_avisos_cuentas.
// Dos clientas mandaron deposito y cuenta sin preguntar, no habia bolivares, y el bot les dijo "Procesamos tu remesa enseguida".
//   1) al cliente se le dice que no hay, sin el sticker de aprobado; 2) el pedido va igual al grupo, con NOTA arriba;
//   3) la cuenta queda marcada en Supabase: cuentas[0].esperaMoneda = { id, nombre, jid };
//   4) cuando el equipo dice "si hay bs" en el grupo de ordenes, "Avisos: pasar cuentas y tasas" quita la marca, le avisa al cliente
//      (una sola vez, y solo si no se ha pagado) y lo dice en los grupos.
// El efectivo de Venezuela va por ciudad (efectivo_ciudad_jk.js: id 'EFECTIVO|Mérida', filas = las de la hoja). Si el pais de la cuenta no es seguro no se avisa nada: nunca se adivina.
const ID_DESTINO_JK = { 'USDT': 'BINANCE', 'Zelle': 'ZELLE', 'España': 'Europa', 'República Dominicana': 'Dominicana' };
const idDestinoJK = pais => ID_DESTINO_JK[String(pais || '').trim()] || String(pais || '').trim();
// Las monedas que hoy NO se pueden enviar. m: monedasDeHoy(..., 'detal') ya junto con la hoja (conHojaJK).
function sinMonedaHoyJK(m, nombreDe){
  return Object.keys(m || {}).filter(id => m[id].e !== 'si' || m[id].solo === 'recibo').map(id => {
    const n = nombreDe(id);
    return { id, nombre: n === id && id !== 'ZELLE' ? 'envíos a ' + n : n, hoja: m[id].e === 'cerrado' || m[id].solo === 'recibo' };      // hoja: lo dice la hoja, no solo "por hoy"
  });
}
const buscaSinMonedaJK = (lista, pais) => pais ? (lista || []).find(x => x && x.id === idDestinoJK(pais)) || null : null;
const listaTxtJK = l => l.length < 2 ? (l[0] || '') : l.slice(0, -1).join(', ') + ' ni ' + l[l.length - 1];
const nombresTxtJK = (l, y) => { const n = l.map(x => x.nombre).filter((x, i, a) => a.indexOf(x) === i); return y ? n.join(' y ') : listaTxtJK(n); };
const MARCA_ESPERA_JK = 'actualicemos la tasa te informamos';
// Lo que se guarda en cuentas[0].esperaMoneda.
const marcaEsperaJK = (esp, jid) => Object.assign({ id: esp.id, nombre: esp.nombre }, jid ? { jid } : {}, esp.hoja === false ? { hoja: false } : { hoja: true }, esp.filas ? { filas: esp.filas } : {});
const NOTA_ESPERA_JK = esp => '⏳ No hay ' + esp.nombre + ', el cliente ya está avisado';
// faltan: [{ id, nombre }] de las cuentas de este pedido; total: cuantas cuentas trae; cuantas: cuantas de ellas esperan.
function fraseEsperaJK(faltan, total, cuantas){
  const parte = total > cuantas, varias = cuantas > 1;
  return 'En este momento no tenemos ' + nombresTxtJK(faltan) + '. Apenas ' + MARCA_ESPERA_JK + ' y procesamos '
    + (parte ? (varias ? 'esas transferencias' : 'esa transferencia') : (varias ? 'tus transferencias' : 'tu transferencia')) + ' 🙏' + (parte ? ' Lo demás ya lo estamos procesando ✅' : '');
}
// ---------- cuando ya hay (grupo de ordenes) ----------
const cuentasDeJK = r => { let c = r && r.cuentas; if (typeof c === 'string') try { c = JSON.parse(c); } catch(e){ c = []; } return Array.isArray(c) ? c : []; };
// Las monedas que se acaban de decir que SI hay para el detal y para enviar. dicho: [{ id, e, solo, lado }] ("si hay bs solo al mayor" no cuenta).
const yaHayDetalJK = dicho => (dicho || []).filter(d => d && d.solo !== 'recibo' && (d.lado ? d.lado.detal === 'si' : d.e === 'si')).map(d => d.id);
// Las filas que esperaban una de esas monedas y siguen sin pagar -> lo que se guarda en cada una (sin la marca).
// ya: { ids, filas (del efectivo), porHoja } (porHoja: lo vio en la hoja, nadie lo dijo; lo de "ya no hay por hoy" espera a que lo digan).
const yaSirveJK = (esp, ya) => !!esp && !(ya.porHoja && esp.hoja === false) && ((ya.ids || []).indexOf(esp.id) !== -1 || (esp.filas || []).some(k => (ya.filas || []).indexOf(k) !== -1));
function filasQueEsperanJK(filas, ya, ahora){
  return (filas || []).filter(r => r && r.id && !r.error && (r.estado === 'en_proceso' || r.estado === 'en_espera') && !/^CUENTA BORRADA/.test(String(r.notas || ''))).map(r => {
    const cs = cuentasDeJK(r), esp = (cs[0] || {}).esperaMoneda;
    if (!yaSirveJK(esp, ya)) return null;
    const { esperaMoneda, ...resto } = cs[0];
    const pub = Array.isArray(r.id_msgs_grupo) ? r.id_msgs_grupo.length : /\w/.test(String(r.id_msgs_grupo || ''));
    return { filaId: r.id, cuentas: [Object.assign(resto, { monedaAvisada: new Date(ahora).toISOString() })].concat(cs.slice(1)),
             esp, nombre: String(r.nombre_cliente || 'Cliente'), monto: typeof resto.monto === 'number' ? resto.monto : null,
             numero: String(esp.jid || r.whatsapp || ''), grupo: r.estado === 'en_proceso' && pub ? String(resto.grupo || '') : null };
  }).filter(x => x && x.numero);
}
// Un mensaje por cliente, aunque tenga varias cuentas esperando. abre: '' si esta abierto; si no, "mañana a partir de las 9:00 am".
function avisosDeMonedaJK(filas, abre){
  const por = {};
  for (const f of filas) (por[f.numero] = por[f.numero] || []).push(f);
  return Object.keys(por).map(numero => {
    const l = por[numero], una = l.length === 1;
    return { numero, nombre: l[0].nombre, montos: l.map(f => f.monto), filas: l.map(f => f.filaId),
             texto: '¡Buenas noticias! 🙌 Ya tenemos ' + nombresTxtJK(l.map(f => f.esp), true) + '. ' + (una ? 'Tu transferencia sale ' : 'Tus transferencias salen ') + (abre || 'en un momento') + ' y por aquí te paso ' + (una ? 'el comprobante' : 'los comprobantes') + ' 🙏' };
  });
}
const montoTxtJK = n => typeof n === 'number' ? ' $' + (Number.isInteger(n) ? n : n.toFixed(2)) : '';
// Una nota por grupo con los pedidos que ya se pueden pagar (los de la noche que aun no salen al grupo no llevan nota).
function notasDeGrupoJK(filas, transferir){
  const por = {};
  for (const f of filas) if (f.grupo !== null) (por[f.grupo || transferir] = por[f.grupo || transferir] || []).push(f);
  return Object.keys(por).map(g => ({ number: g, text: '✅ Ya hay ' + nombresTxtJK(por[g].map(f => f.esp), true) + ', se puede pagar:\n' + por[g].map(f => '• ' + f.nombre + montoTxtJK(f.monto)).join('\n') }));
}
// Lo que se contesta en el grupo de ordenes: a quien se le aviso, y a quien no se pudo.
function resumenAvisosJK(clientes, salio){
  const quien = c => c.nombre + (c.montos.map(montoTxtJK).filter(Boolean).join(' y') || ''), si = clientes.filter((c, i) => salio[i]), no = clientes.filter((c, i) => !salio[i]);
  const lista = l => l.length < 2 ? l.join('') : l.slice(0, -1).join(', ') + ' y ' + l[l.length - 1];
  return [si.length ? '📣 Le avisé a ' + si.length + (si.length === 1 ? ' cliente' : ' clientes') + ' que esperaba' + (si.length === 1 ? '' : 'n') + ': ' + lista(si.map(quien)) + '.' : '',
          no.length ? '⚠️ No pude avisarle a ' + lista(no.map(quien)) + '. Escríbanle ustedes.' : ''].filter(Boolean).join('\n');
}
