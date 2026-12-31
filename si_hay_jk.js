// ===== LO QUE SI HAY HOY, Y QUE LA IA NO DIGA "NO HAY" (detal, Kelvin, 31/12) =====
// UNICO sitio: si_hay_jk.js. Lo copia build_ia_atencion ("Code in JavaScript" y "Respuesta Final").
// A las 9:46 no habia bolivares y el bot lo dijo. A las 12:43 el equipo escribio "si hay bs", y a la 1:37 la IA repitio lo de la mañana:
// solo se le decia lo que NO hay. Ahora (1) se le dice tambien lo que SI hay, y (2) si aun asi lo niega, se corrige antes de enviarlo.
// paises: la lista de tasas ({ Pais, Envio, Recibo }); m: monedasDeHoy(..., 'detal') ya junto con la hoja (conHojaJK). Ecuador y el efectivo no entran.
function siHayHoyJK(lista, m){
  const out = [];
  for (const p of lista || []){
    if (/efectivo|^\s*ecuador\s*$/i.test(p.Pais)) continue;
    const id = monedasEnJK(p.Pais)[0] || String(p.Pais).trim(), st = (m || {})[id];
    if (typeof p.Envio !== 'number' || typeof p.Recibo !== 'number' || (st && (st.e !== 'si' || st.solo)) || out.some(x => x.id === id)) continue;
    out.push({ id, nombre: nombreMonedaJK(id) });
  }
  return out;
}
const textoSiHayIA = si => !(si || []).length ? '' : 'SI HAY HOY: ' + si.map(x => x.nombre === x.id ? x.id : x.id + ' (' + x.nombre + ')').join(', ')
  + '. Vale MAS que lo que se dijo antes en este chat: si mas temprano le dijiste al cliente que uno de estos no estaba disponible, YA CAMBIO. Si pregunta si hay (tambien si escribe "no hay bs", que es una pregunta), dile que SI hay y ofrecele cotizar. NUNCA digas que uno de estos no hay o no esta disponible.';
// "Por ahora no está disponible", "De momento no tenemos bolívares". No: "no hay problema", "no tenemos oficina", ni nada del efectivo, de una cuenta o de recibir.
const NO_DISPONIBLE_JK = /\bno (?:esta|estan|se encuentran?|tenemos) disponibles?\b/;
// La moneda va pegada al "no hay" ("no hay costo extra para Venezuela" no niega nada), antes o despues.
const MON_JK = '(?:' + MONEDAS_JK.map(m => m[2]).join('|') + ')', NO_HAY_JK = '\\bno (?:hay|tenemos|contamos con|nos quedan?|estamos (?:trabajando|enviando|manejando)|manejamos)\\b';
const NIEGA_JK = new RegExp(NO_HAY_JK + '(?:[ ,]+(?:mas|de|los|las|en|este|estos|momentos?|por|ahora|ahorita|hoy|aun|todavia|envios?|enviando|transferencias?|a|con|hacia|para|moneda|disponibles?))*[ ,]+' + MON_JK + '\\b|\\b' + MON_JK + '[ ,]+(?:(?:por|ahora|ahorita|hoy|ya|aun|todavia|en|este|momento)[ ,]+)*' + NO_HAY_JK);
const PROMETE_JK = /\b(?:te|le) (?:aviso|avisamos|avisaremos|informo|informamos|informaremos)\b|\bapenas (?:haya|tengamos|actualicemos|llegue)/;
const APARTE_JK = /\befectivo|\bcuentas?\b|\boficinas?\b|\brecib|\bdesde\b|\bcomision|\bproblema/;
// Que monedas niega esta frase. Con "no hay" tiene que nombrar la moneda; "no esta disponible" a secas es la que acaba de decir el cliente.
function niegaMonedaJK(frase, delCliente){
  const s = llanoMonedaJK(frase);
  const nd = NO_DISPONIBLE_JK.test(s);
  if (!(nd || NIEGA_JK.test(s)) || APARTE_JK.test(s)) return [];
  const ids = monedasEnJK(s);
  return ids.length ? ids : nd ? delCliente : [];
}
// -> el texto corregido, o el mismo si no habia nada que corregir.
function corrigeNoHayJK(texto, cliente, siHay){
  const si = siHay || [], tiene = id => si.some(x => x.id === id), pide = llanoMonedaJK(cliente);
  if (!si.length || !texto || /\befectivo\b/.test(pide)) return texto;
  const delCliente = monedasEnJK(pide), partes = String(texto).split(/(\n+|(?<=[.!?🙏])\s+)/u), mal = [], quedan = [];
  for (let i = 0; i < partes.length; i += 2){
    const niega = niegaMonedaJK(partes[i], delCliente);
    if (niega.length && niega.every(tiene)){ for (const id of niega) if (mal.indexOf(id) === -1) mal.push(id); }
    else quedan.push(partes[i], partes[i + 1] || '');
  }
  if (!mal.length) return texto;
  const nom = mal.map(id => si.find(x => x.id === id)), mon = nom.filter(x => x.nombre !== x.id || x.id === 'ZELLE').map(x => x.nombre), pais = nom.filter(x => x.nombre === x.id && x.id !== 'ZELLE').map(x => x.id);
  const frase = 'Sí, ' + [mon.length ? 'ya tenemos ' + mon.join(' y ') : '', pais.length ? 'ya estamos enviando a ' + pais.join(' y ') : ''].filter(Boolean).join(' y ') + ' 🙌';
  // Lo de "te avisamos apenas haya" sobra, y un 🙏 suelto tambien. Si queda algo mas (un precio, la respuesta a otra pregunta), se deja.
  const resto = quedan.join('').split('\n').filter(l => !PROMETE_JK.test(llanoMonedaJK(l)) && /[a-z0-9]/i.test(l)).join('\n').trim();
  if (resto && !/^(?:hola|buen[oa]?s?(?: (?:d[ií]as?|tardes?|noches?))?)[\s,.!👋😊]*$/i.test(resto)) return frase + '\n' + resto;
  return (resto ? resto.replace(/[\s,.]+$/, '') + ' ' : '') + frase + (/\d/.test(pide) ? ' ¿Me confirmas el monto y desde dónde envías, para cotizarte?' : ' ¿Qué monto quieres enviar?');
}
