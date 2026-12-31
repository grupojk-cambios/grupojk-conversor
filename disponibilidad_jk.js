// ===== ¿HAY MONEDA? (Kelvin, 21/12: "¿hay USDT?... como lo podemos hacer para que sepa?") =====
// UNICO sitio: disponibilidad_jk.js. Lo copian al construirse el bot principal, "Avisos: pasar cuentas y tasas" y el mayor.
//   dichoDisponibilidad:     el equipo LO DICE en el grupo de avisos ("hay usdt", "no hay bs", "usdt listo por hoy", "hay zelle hasta 500").
//   preguntaDisponibilidad:  un cliente (o el equipo) LO PREGUNTA ("¿hay usdt?", "nada de bs?", "tienes zelle para 280$?").
// Se guarda en Redis (monedasJK) con el dia: { dia, m: { BINANCE: { e: 'si' | 'no' | 'agotado', max, t, solo } } }. Otro dia = no se sabe = silencio.
// solo (Kelvin, 23/12): 'envio' ("Si hay Chile solo(envío)") = se manda a ese país, pero no se recibe desde allá; 'recibo' ("solo recibir") = al revés.
// Lo copia tambien el bot del detal (build_ia_atencion.ps1): textoMonedasIA y estadoPaisJK.
// El EFECTIVO no entra: depende de la ciudad, lo contesta el equipo.
const MONEDAS_JK = [
  ['BINANCE', 'USDT', 'usdt|tether|binance'],
  ['Venezuela', 'bolívares', 'bs|bolivares|bolivar|bolos|venezuela|vzla|pago movil'],
  ['ZELLE', 'Zelle', 'zelles?|zele'],
  ['Colombia', 'pesos colombianos', 'colombia|cop|nequi|bancolombia|pesos col(?:ombianos)?'],
  ['Perú', 'soles', 'peru|soles|yape|plin'],
  ['Chile', 'pesos chilenos', 'chile|clp|pesos chil(?:enos)?'],
  ['Argentina', 'pesos argentinos', 'argentina|ars|pesos arg(?:entinos)?'],
  ['Brasil', 'reales', 'brasil|brl|reales|pix'],
  ['Bolivia', 'bolivianos', 'bolivia|bolivianos'],
  ['Uruguay', 'pesos uruguayos', 'uruguay|pesos uruguayos'],
  ['Paraguay', 'guaraníes', 'paraguay|guaranies'],
  ['México', 'pesos mexicanos', 'mexico|mxn|pesos mex(?:icanos)?'],
  ['Europa', 'euros', 'europa|euros?|espana'],
  ['Panamá', 'Panamá', 'panama'],
  ['Cuba', 'pesos cubanos', 'cuba|pesos cubanos'],
  ['Costa Rica', 'colones', 'costa rica|colones'],
  ['Nicaragua', 'córdobas', 'nicaragua|cordobas'],
  ['Honduras', 'lempiras', 'honduras|lempiras'],
  ['Guatemala', 'quetzales', 'guatemala|quetzales'],
  ['Dominicana', 'pesos dominicanos', 'republica dominicana|dominicana|pesos dominicanos']
];
const nombreMonedaJK = id => (MONEDAS_JK.find(m => m[0] === id) || [id, id])[1];
const llanoMonedaJK = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
// El saludo de adelante no cuenta: "Buen día, no hay ninguna moneda" (Kelvin, 31/12).
const sinSaludoJK = t => String(t || '').replace(/^\s*(?:(?:hola|feliz|saludos|buen(?:[oa]s?)?|d[ií]as?|tardes?|noches?)(?![a-záéíóúñ])[\s,.;:!¡👋🙏☀️]*)+/iu, '').trim();
const RX_MONEDA_JK = '(?:' + MONEDAS_JK.map(m => m[2]).join('|') + ')';
function monedasEnJK(t){
  const s = llanoMonedaJK(t);
  return MONEDAS_JK.filter(m => new RegExp('\\b(?:' + m[2] + ')\\b').test(s)).map(m => m[0]);
}
// Lo que dice el equipo. Cada parte ("hay usdt, no hay bs") tiene que entenderse ENTERA; si sobra una palabra, no era esto (null).
// [{ id, e, max, lado }] o { duda: 'BINANCE' } con "usdt listo" (¿listo porque llegó o porque se acabó?).
// "Si hay bs (solo al detal)", "no hay usdt al mayor" (Kelvin, 26/12): lado = { detal: 'si', mayor: 'no' }, solo con lo que se dijo. "solo" en un lado
// quiere decir que en el otro no. Sin nombrar lado, vale para los dos. "al mayor no hay", sin moneda, es la misma de antes.
const RX_LADO_JK = '(?:(?:al|a|en|para|por|del?)\\s+)?(?:(?:el|los|clientes)\\s+)*(?:(?:al|del?)\\s+)?(?:detal|detalle|mayor|mayoristas?)';
// "Si hay todas", "no hay ninguna", "hay todas menos bs" (Kelvin, 28/12): id '*' = todas las de la hoja (se abre en "Armar Respuesta"); lo que va despues de
// "menos" es lo contrario. "hay moneda para todos" o "no hay todas" no es claro: null.
const RX_TODAS_JK = '(?:tod[oa]s?(?:\\s+(?:las|los|mis|nuestras))?(?:\\s+(?:monedas?|pais(?:es)?))?|ningun[oa]?(?:\\s+(?:monedas?|pais(?:es)?))?)(?:\\s+activ[oa]s?)?';
function dichoDisponibilidad(texto){
  const crudo = sinSaludoJK(texto);
  if (!crudo || crudo.length > 140 || /[?¿]/.test(crudo)) return null;
  const s = llanoMonedaJK(crudo).replace(/(\d)[.,](\d{3})\b/g, '$1$2').replace(/[^a-z0-9$,;.\n]+/g, ' ')
    .replace(/^\s*(?:(?:hola|buenas|buenos|dias?|tardes?|noches?|bot|jk|mira|oye|ok|listo|anota|avisa|dile|diles|que|a|los|clientes)\s+)+(?=\S)/, m => /\blisto\b/.test(m) ? m : '');
  const menos = [];
  let ecuador = false;      // "menos Ecuador": no se apaga desde aqui (de ahi pagan los clientes), pero se avisa
  // (28/12) "tampoco hay Colombia", "ni Bolivia", "o menos México": cada uno es un "no hay" aparte
  const conTampoco = s.replace(/[,\s]*(?:\b(?:y|ni|o)\s+)?\btampoco\b(?:\s+(?:hay|tenemos|tengo|queda|quedan))?/g, '; no hay'), hayTodas = new RegExp('\\b' + RX_TODAS_JK + '\\b').test(s);
  let sinMenos = !hayTodas ? conTampoco : conTampoco.replace(/(?:\b(?:y|ni|o)\s+)?\b(?:menos|excepto|salvo)\s+((?:(?!\b(?:no|si|ya|hay)\b)[^;.\n])+)/g, (x, l) => {
    const resto = l.replace(new RegExp('\\b' + RX_MONEDA_JK + '\\b', 'g'), ' ').replace(/\b(?:y|o|ni|en|de|el|la|los|las|menos|excepto|salvo|ecuador)\b|[,\s]+/g, '');
    if (resto) return x;
    if (/\becuador\b/.test(l)) ecuador = true;
    menos.push(...monedasEnJK(l)); return ' ; ';
  });
  if (hayTodas) sinMenos = sinMenos.replace(/\bno (?:hay\s+)?ecuador\b/g, () => { ecuador = true; return ' '; });
  // "tampoco hay Colombia, México": la moneda sola sigue a la de antes
  if (hayTodas || conTampoco !== s) sinMenos = sinMenos.replace(new RegExp(',\\s*(?:(?:y|ni|o)\\s+)?(?=' + RX_MONEDA_JK + '\\s*(?:[,;.\\n]|$|(?:y|ni|o)\\b))', 'g'), ' y ');
  const conLados = sinMenos.replace(/\bpero\s+(?=(?:(?:solo|solamente|unicamente)\s+)?(?:al|para el)\s+(?:detal|mayor)\b(?!\s+(?:si|no|ya|hay)\b))/g, '').replace(new RegExp('\\b((?:y\\s+|pero\\s+)?(?:(?:ya\\s+)?(?:si|no)\\s+(?:hay\\s+)?(?:al|en el|para el)\\s+(?:detal|mayor)|(?:al|en el|para el)\\s+(?:detal|mayor)\\s+(?:si|no|ya no)))\\b', 'g'), (x, p1, i) => i ? '; ' + p1.replace(/^(?:y|pero)\s+/, '') : x);
  const partes = conLados.split(/[,;.\n]+|\bpero\b|\by\s+(?=(?:ya\s+|si\s+|aun\s+|todavia\s+)*(?:no|hay|tenemos|llego|llegaron|esperando)\b)/).map(x => x.trim()).filter(Boolean);
  if (!partes.length) return null;
  const out = {};
  let duda = '', idsAntes = [];
  for (const p of partes){
    const lados = [];
    let r = ' ' + p.replace(new RegExp('\\b' + RX_LADO_JK + '\\b', 'g'), x => { lados.push(/detal/.test(x) ? 'detal' : 'mayor'); return ' '; }) + ' ';
    let todas = '';
    r = r.replace(new RegExp('(\\bpara\\s+)?\\b' + RX_TODAS_JK + '\\b'), (x, para) => { if (para) return x; todas = /ningun/.test(x) ? 'ninguna' : 'todas'; return ' '; });
    if (todas && monedasEnJK(p).length) return null;
    const ids = todas ? ['*'] : monedasEnJK(p).length ? monedasEnJK(p) : lados.length ? idsAntes : [];
    if (!ids.length) return null;
    idsAntes = ids;
    r = r.replace(new RegExp('\\b' + RX_MONEDA_JK + '\\b', 'g'), ' ');
    let solo = '';
    r = r.replace(/\b(?:solo|solamente|unicamente)\s+(?:(?:para|de|por|en|hacemos|hago)\s+)*(?:recib(?:os?|e|en|ir|imos))\b(?:\s+(?:de|desde)\b)?/, () => { solo = 'recibo'; return ' '; });
    r = r.replace(/\b(?:solo|solamente|unicamente)\s+(?:(?:para|de|por|en|hacemos|hago)\s+)*(?:envi(?:os?|a|ar|amos))\b(?:\s+(?:a|para|hacia)\b)?/, () => { solo = solo ? 'los dos' : 'envio'; return ' '; });
    let soloLado = false;
    if (lados.length) r = r.replace(/\b(?:solo|solamente|unicamente|nada mas)\b/g, () => { soloLado = true; return ' '; });
    let max = null;
    r = r.replace(/\bhasta\s+\$?\s*(\d+)\s*(?:\$|usd|dolares)?/, (x, n) => { max = Number(n); return ' '; });
    // (22/12, Kelvin: "Si hay bolivares $5000") el monto sin "hasta": con $ siempre; sin $ solo en USDT y Zelle ("hay 500 usdt"), porque
    // "quedan 954000 bs" son bolivares.
    // "entraron 4000$ de bs", "hay 2000$ mas de bs" (Kelvin, 22/12): suma = true, se SUMA a lo que quedaba en vez de reemplazarlo.
    let suelto = false, suma = false;
    if (max === null){
      const enDolar = ids.every(id => id === 'BINANCE' || id === 'ZELLE');
      r = r.replace(enDolar ? /\$?\s*\b(\d+)\b\s*(?:\$|usd|dolares)?/ : /\$\s*(\d+)\b|\b(\d+)\s*(?:\$|usd\b|dolares\b)/, (x, a, b) => { max = Number(a) || Number(/^\d+$/.test(b) ? b : 0); suelto = true; return ' '; });
      if (suelto && (!(max > 0) || ids.length > 1)) return null;
    }
    const RX_SUMA = /\b(?:entr(?:o|aron|an)|llego|llegaron|sum(?:a|ale|ar|en)|agreg(?:a|ale|ar|uen)|compr(?:e|amos|aron)|ped(?:i|imos)|mas)\b/g;
    if (suelto && RX_SUMA.test(r)){ suma = true; r = r.replace(RX_SUMA, ' '); }
    const quita = re => { const v = re.test(r); r = r.replace(re, ' '); return v; };
    const porHoy = quita(/\b(?:por hoy|hasta manana|para hoy)\b/);
    const no = quita(/\b(?:no hay|no tenemos|no tengo|no queda|no quedan|no quedo|no ha llegado|no llego|no llega|ya no|se acabo|se acabaron|se termino|agotad[oa]s?|esperando|esperamos|nada de|sin|aun no|todavia no|no)\b/);
    const acabo = /se acab|se termin|agotad|ya no/.test(p);
    const si = quita(/\b(?:si hay|si ha|ya hay|hay|tenemos|tengo|quedan?|llego|llegaron|disponibles?|si)\b/) || suma;
    const listo = quita(/\b(?:listos?|listas?)\b/);
    r = r.replace(/\b(?:disponibles?|llego|llegaron|mas|ya|y|o|ni|de|en|el|la|los|las|moneda|hoy|ahora|ahorita|aun|todavia|nada|por|para|envios?|enviar|bastante|bueno|bien|momento|los momentos)\b/g, ' ').replace(/[$\s]+/g, '');
    if (r) return null;
    let e = '';
    if (listo && todas) return null;                             // "todo listo" es charla
    if (listo && !no && !si){ if (porHoy) e = 'agotado'; else { duda = duda || ids[0]; continue; } }
    else if (no) e = (acabo || porHoy) ? 'agotado' : 'no';
    else if (si) e = 'si';
    if (solo === 'los dos') return null;
    if ((solo || soloLado) && !e) e = 'si';                      // "Chile solo envío", "bs solo al detal"
    if (solo && e !== 'si') return null;
    if (!e || (suelto && e !== 'si')) return null;
    if (todas && (max !== null || solo || (todas === 'todas') !== (e === 'si'))) return null;
    const uno = lados.length && lados.every(x => x === lados[0]) ? lados[0] : '', otro = uno === 'detal' ? 'mayor' : 'detal';
    const lado = uno ? Object.assign({ [uno]: e }, soloLado && e === 'si' ? { [otro]: 'no' } : {}) : null;
    for (const id of ids) juntaDichoJK(out, Object.assign({ id, e, max: e === 'si' ? max : null }, suma ? { suma: true } : {}, solo ? { solo } : {}, lado ? { lado } : {}, todas && ecuador ? { ecuador } : {}));
    if (todas) for (const id of menos) juntaDichoJK(out, Object.assign({ id, e: e === 'si' ? 'no' : 'si', max: null }, uno ? { lado: { [uno]: e === 'si' ? 'no' : 'si' } } : {}));
  }
  if (duda) return { duda };
  return Object.keys(out).map(k => out[k]);
}
// Lo de un lado se suma a lo ya dicho de esa moneda en el mismo mensaje ("hay bs al detal, al mayor no"); lo demas reemplaza, como siempre.
function juntaDichoJK(out, d){
  const a = out[d.id];
  if (!d.lado || !a){ out[d.id] = d; return; }
  const base = a.lado || { detal: a.e, mayor: a.e }, lado = Object.assign({}, base, d.lado), si = lado.detal === 'si' || lado.mayor === 'si';
  const j = Object.assign({}, a, d.e === 'si' ? d : {}, { e: si ? 'si' : d.e, max: si ? (d.max || a.max || null) : null });
  if (lado.detal && lado.detal === lado.mayor) delete j.lado; else j.lado = lado;
  out[d.id] = j;
}
// Una LISTA de paises en el grupo de ordenes (Kelvin, 23/12: "aqui le voy a pasar que paises hay, y que saldo en cada pais"), un pais por
// renglon o separados por comas: "Hay: / Colombia $2000 / Peru / Chile no". El renglon sin "hay" hereda el del titulo o el de arriba; sin
// nada, vale solo si trae monto en $ o "si"/"no". { dicho, faltan } (faltan = los renglones que no se entendieron) o null si no es una lista.
function listaMonedasJK(texto){
  const crudo = sinSaludoJK(texto);
  if (!crudo || crudo.length > 1000 || /[?¿]/.test(crudo) || new RegExp('\\b' + RX_TODAS_JK + '\\b').test(llanoMonedaJK(crudo))) return null;
  const partes = crudo.replace(/^([^\n:]{2,40}):\s*/, '$1\n').split(/\n+|,\s+/).map(x => x.trim()).filter(x => /[a-z]/i.test(x));
  const out = {}, faltan = [];
  let verbo = '', ladoT = '';      // "Hay al detal:" vale para los renglones que no digan otro lado
  partes.forEach((p0, i) => {
    let p = p0;
    const l = llanoMonedaJK(p).replace(/[^a-z0-9$]+/g, ' ').trim();
    if (!monedasEnJK(p).length){
      if (i === 0 && /^(?:(?:hola|bot|hoy|ahorita|si|no|hay|tenemos|saldos?|paises|monedas|disponibles?|que|de|del|por|en|cada|pais|dia|lista|los|las|estos|estas|al|detal|mayor|solo)(?:\s+|$))+$/.test(l)){ ladoT = (l.match(/(?:solo )?(?:al )?\b(?:detal|mayor)\b/) || [''])[0]; verbo = /\bno\b/.test(l) ? 'no hay ' : 'hay '; return; }
      faltan.push(p); return;
    }
    if (ladoT && !/\b(?:detal\w*|mayor\w*)\b/.test(l)) p += ' ' + ladoT;
    let d = dichoDisponibilidad(p);
    if (!d && !/\b(?:si|no|hay|ya|tampoco)\b/.test(l) && (verbo || /\$|\b(?:usd|dolares)\b/.test(l))) d = dichoDisponibilidad((verbo || 'hay ') + p);
    if (!d || d.duda){ faltan.push(p); return; }
    for (const x of d) juntaDichoJK(out, x);
    if (/\b(?:hay|tampoco)\b/.test(l)) verbo = /\b(?:no|tampoco)\b/.test(l) ? 'no hay ' : 'hay ';
  });
  const dicho = Object.keys(out).map(k => out[k]);
  return partes.length >= 2 && dicho.length >= 2 && dicho.length >= faltan.length ? { dicho, faltan } : null;
}
// El EFECTIVO en Venezuela (Kelvin, 28/12): "si hay efectivo Venezuela", "no hay efectivo Mérida", solo o junto a lo demas ("hay todas y efectivo solo al detal").
// Va por ciudad en la hoja, que es lo del detal. "al mayor" es aparte (lado: 'mayor', sin ciudades): vale por el dia y no toca la hoja.
// { resto, efectivo: [{ e, ciudades, lado }] } (sin ciudades = todas), { duda: true } si no dice que es en Venezuela, o null.
const RX_CIUDAD_JK = '(?:merida|(?:el\\s+)?vigia|ejido|tovar|carabobo|valencia|puerto cabello|portuguesa|guanare|acarigua|caracas|maracay|aragua|lara|barquisimeto|falcon|coro|punto fijo|trujillo|valera|zulia|maracaibo|cabimas|ciudad ojeda|anzoategui|puerto la cruz|barcelona|lecheria|el\\s?tigre|nueva esparta|margarita|porlamar|apure|san fernando|tachira|san cristobal|barinas|yaracuy|san felipe|cojedes|san carlos|guarico|miranda|la guaira|vargas|sucre|cumana|monagas|maturin|puerto ordaz|ciudad bolivar|delta amacuro|tucupita|amazonas)';
function separaEfectivoJK(texto){
  const crudo = sinSaludoJK(texto);
  if (!crudo || crudo.length > 1000 || /[?¿]/.test(crudo) || !/\befectivo\b/.test(llanoMonedaJK(crudo))) return null;
  const LADO_E = '(?:al|en el|para el)\\s+(?:detal|mayor)', FIN_E = '(?=\\s|$|[,;.])';      // "al detal al mayor no", sin coma: son dos cosas
  const separado = crudo.replace(new RegExp('\\s+(?:(?:y|pero)\\s+)?(' + LADO_E + '\\s+(?:s[ií]|no|ya no|tampoco)' + FIN_E + '|(?:ya\\s+)?(?:s[ií]|no|tampoco)\\s+(?:hay\\s+)?' + LADO_E + FIN_E + ')', 'gi'), ', $1');
  const trozos = separado.replace(/\s(?:(?:y|ni|o)\s+)?(?:menos|excepto|salvo)\s+(?:el\s+)?(efectivo)/i, ', no hay $1 Venezuela').split(/([,;.\n]+|\s+(?:y|e|o|ni|pero|tambi[eé]n)\s+)/i), resto = [], efectivo = [];
  let verbo = '', antes = false, duda = false, menos = false;      // "todas menos bs y efectivo": el efectivo tampoco
  for (let i = 0; i < trozos.length; i += 2){
    let l = ' ' + llanoMonedaJK(trozos[i]).replace(/[^a-z0-9$]+/g, ' ').trim() + ' ';
    if (!l.trim()) continue;
    const mayor = /\bmayor/.test(l), detal = /\bdetal/.test(l), lado = mayor === detal ? '' : mayor ? 'mayor' : 'detal';
    const suyo = /\b(?:no|sin|tampoco)\b/.test(l) ? 'no' : /\b(?:si|hay|tenemos)\b/.test(l) ? 'si' : '', ciudades = [];
    const quitaCiudades = s => s.replace(new RegExp('\\b' + RX_CIUDAD_JK + '\\b', 'g'), x => { ciudades.push(x); return ' '; });
    const es = /\befectivo\b/.test(l), sobra = s => quitaCiudades(s).replace(new RegExp('\\b' + RX_LADO_JK + '\\b', 'g'), ' ')
      .replace(/\b(?:si|no|ya|hay|tenemos|sin|efectivo|dolares|usd|venezuela|vzla|ciudad(?:es)?|estados?|tod[oa]s?|ningun[oa]?|tampoco|solo|solamente|nada mas|por hoy|hoy|ahorita|ahora|en|de|del|el|la|las|los|para|tambien|y|e)\b/g, ' ').trim();
    if (!es && !(antes && !sobra(l) && (ciudades.length || mayor || detal))){ antes = false; if (suyo) verbo = suyo; menos = /\b(?:menos|excepto|salvo)\b/.test(l) || (menos && !suyo); resto.push(i && resto.length ? trozos[i - 1] : '', trozos[i]); continue; }
    ciudades.length = 0;
    if (sobra(l)) return null;
    const ultimo = efectivo[efectivo.length - 1], anota = (e, ld) => efectivo.push({ e, ciudades: ld === 'mayor' ? [] : ciudades.slice(), lado: ld });
    if (es || mayor || detal){
      const e = suyo || (!es ? ultimo.e : (menos && !lado ? (verbo === 'no' ? 'si' : 'no') : verbo) || (lado ? 'si' : ''));
      if (!e || (mayor && ciudades.length)) return null;                    // el mayor va completo, no por ciudad
      const solo = /\b(?:solo|solamente|nada mas)\b/.test(l) && e === 'si';
      if (mayor && detal){ anota(e, 'detal'); anota(e, 'mayor'); } else anota(e, lado);
      if (solo && lado) anota('no', lado === 'detal' ? 'mayor' : 'detal');
      if (es && !ciudades.length && !/\b(?:venezuela|vzla)\b/.test(l) && !lado && !mayor && !menos && !(/\btampoco\b/.test(l) && resto.length)) duda = true;
      verbo = e;
    } else if (ultimo.lado === 'mayor') return null;
    else if (suyo && suyo !== ultimo.e) anota(suyo, ultimo.lado);
    else ultimo.ciudades.push(...ciudades);
    antes = true;
  }
  if (duda && !efectivo.some(x => x.ciudades.length || x.lado)) return { duda: true };
  const r = resto.join('').trim();
  return { resto: /[a-z]/.test(llanoMonedaJK(r).replace(/\b(?:si|no|ya|hay|tenemos)\b/g, '')) ? r : '', efectivo };
}
// Un cliente del mayor pregunta por el efectivo en Venezuela ("¿hay efectivo en vzla?", "tasa efectivo Caracas?"). Tiene que decir que es en Venezuela, y si
// sobra una palabra no es esto ("¿ya entregaron el efectivo en Caracas?" es de un pedido suyo).
function preguntaEfectivoJK(texto){
  const crudo = String(texto || '').trim();
  if (!crudo || crudo.length > 120) return false;
  const s = ' ' + llanoMonedaJK(crudo).replace(/@\d+/g, ' ').replace(/\$?\s*\b\d{1,5}\b\s*(?:\$|usd\b|dolares\b)?/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim() + ' ';
  const lugar = new RegExp('\\b(?:venezuela|vzla|' + RX_CIUDAD_JK + ')\\b', 'g');
  if (!/\b(?:efectivo|cash)\b/.test(s) || !s.match(lugar)) return false;
  if (!/[?¿]/.test(crudo) && !/\b(?:hay|habra|tienen?|tienes|tendras?|tendran|entregan?|entregas|manejan?|trabajan|hacen|tasa|cuanto|a como|como esta)\b/.test(s)) return false;
  return !s.replace(lugar, ' ').replace(/\b(?:efectivo|cash|hay|habra|tienen?|tienes|tendras?|tendran|entregan?|entregas|entregar|entregas?|manejan?|trabajan|hacen|estan|entregando|trabajando|disponibles?|disponibilidad|tasas?|precio|porcentaje|cuanto|cuesta|cobran?|cobras|esta|sale|como|a|es|el|la|las|los|de|del|en|por|para|con|y|o|dolares|usd|hoy|ahorita|ahora|aun|todavia|algo|enviar|envios?|mandar|hola|buen[oa]?s?|dias?|tardes?|noches?|amig[oa]s?|bro|disculpen?|disculpa|favor|porfa\w*|que|tal|ustedes|uds|una|consulta|pregunta)\b/g, ' ').trim();
}
// Si hoy dijeron que hay efectivo para el MAYOR ("si hay efectivo al mayor"): va en la misma clave de Redis y vale por el dia.
function efectivoMayorHoy(crudo, ahora){
  let v = crudo;
  try { if (typeof v === 'string') v = JSON.parse(v); } catch(e){ v = null; }
  return !!v && v.dia === new Date(ahora - 5 * 3600000).toISOString().slice(0, 10) && v.efectivoMayor === true;
}
// "hay bs 4000", sin decir si son $: true si con el $ se entenderia (se le pregunta en vez de callarse).
function faltaDolarJK(texto){
  if (dichoDisponibilidad(texto) || /\$/.test(String(texto || ''))) return false;
  return !!dichoDisponibilidad(String(texto || '').replace(/(\d[\d.,]*\d|\d)/, '$1\$'));
}
// Lo que pregunta un cliente: { ids, monto, futuro, aviso } o null. futuro = si VAN A TENER ("¿van a sacar bolívares hoy?", Kelvin 23/12);
// aviso = pide que le AVISEN ("cuando tengan bs me avisan porfa", 23/12). Una charla con "hay" o "tienes" y otra cosa encima no es esto.
function preguntaDisponibilidad(texto){
  const crudo = String(texto || '').trim();
  if (!crudo || crudo.length > 120) return null;
  const s = llanoMonedaJK(crudo).replace(/@\d+/g, ' ');
  if (/\d{8,}/.test(s.replace(/[\s\-]/g, ''))) return null;
  const n = s.replace(/[^a-z0-9$?¿\s]+/g, ' ').replace(/\s+/g, ' ').trim();
  const PUENTE = '(?:\\s+(?:de|del|en|por|para|a|algo|aun|todavia|mas|ni|nada|ya|disponibles?|disponibilidad|enviar|envios?|hoy|unos|algunos|en este momento|\\$?\\d+\\s*\\$?|usd|dolares))*';
  // "cuando tengan bs me avisan" ("me avisan cuando llegue mi pago movil" o "...los bs" es de un pago suyo: no entra)
  const pideAviso = /\b(?:avis\w+|dic(?:e|es|en)|dime|digan(?:me)?|escrib\w+|notific\w+|inform\w+)\b/.test(n) && !/\b(?:mi|mis|pedidos?)\b/.test(n)
    && new RegExp('\\b(?:cuando|apenas|si|al|en cuanto)\\s+(?:ya\\s+)?(?:hay|haya|tener|teng(?:a|as|an)|tienen?|tienes|saquen?|sacan|llegue|lleguen)' + PUENTE + '\\s+' + RX_MONEDA_JK + '\\b').test(n);
  if (/\b1\s*(?:[-xa]|por)\s*1\b|\buno a uno\b|\ba como\b/.test(s)) return null;      // un precio especial (1-1) lo da el equipo
  // (24/12) "tienes envío para Colombia" SI pregunta si hay: ese "envio" no es el de "ya te envío el pago" ni "ya se envió".
  if (/\b(?:cuant[oa]s?|cuentas?|cta|tasas?|precio|efectivo|cash|fisico|billetes?|problemas?|fall\w*|error|refleja\w*|comision\w*|devol\w*|demora\w*|pendientes?|debes?|debo|pagar(?:me|le)?|mand\w+|(?!(?<=\b(?:hay|tienen?|tienes)\s+)envio\s+(?:para|a|hacia)\b)envi(?:o|e|aste|aron|ado)|pas(?:o|e|aste|aron|ado)|comprobante|captur\w*|cupo|avis\w+)\b/.test(s.replace(/para (?:pasar\w*|enviar\w*)/g, ' ').replace(/\bavis(?:a|as|an|ar|ame|anme|arme|e|en|eme|enme)\b/g, m => pideAviso ? ' ' : m))) return null;
  const HAY = '(?:hay|tienen?|tienes|tendras?|tendran|queda|quedan|quedo|quedaron|llego|llegaron|disponibles?|nada de|nada)';
  // ("¿a que hora llegan los bs?" o "van a sacar los bs de mi pedido" es de un pago suyo: no entra)
  const FUTURO = '(?:van?\\s+a\\s+(?:sacar|tener|haber|trabajar|vender)|sacan|sacaran|habra|tendras?|tendran)';
  const futuro = !/\b(?:mi|mis|pedidos?)\b/.test(n) && (new RegExp('\\b' + FUTURO + PUENTE + '\\s+' + RX_MONEDA_JK + '\\b').test(n)
    || new RegExp('\\b' + RX_MONEDA_JK + '\\s+(?:hoy\\s+)?' + FUTURO + '\\b').test(n));
  // "Tal vez USDT??", "Buenas tardes para peru???" (Kelvin, 23/12): SOLO la moneda, con saludo o relleno, y preguntando
  const soloMoneda = (/[?¿]/.test(crudo) || /\b(?:tal vez|quizas?|de casualidad)\b/.test(n)) && new RegExp('\\b' + RX_MONEDA_JK + '\\b').test(n)
    && !n.replace(new RegExp('\\b' + RX_MONEDA_JK + '\\b', 'g'), ' ').replace(/\b(?:hola|buen[oa]?s?|dias?|tardes?|noches?|amig[oa]s?|bro|disculpen?|por favor|porfa\w*|tal vez|quizas?|de casualidad|para|pa|y|o|de|hoy|ahorita)\b/g, ' ').replace(/[?¿\s]+/g, '');
  const pide = futuro || pideAviso || soloMoneda || new RegExp('\\b' + HAY + PUENTE + '\\s+' + RX_MONEDA_JK + '\\b').test(n)
    || new RegExp('\\b' + RX_MONEDA_JK + '\\s+(?:hay|disponibles?|tienes|tienen?|tendras?)\\b').test(n);
  if (!pide) return null;
  // sin signo de pregunta solo vale si el mensaje es practicamente eso ("viejo tendrá usdt", "aun nada de bs")
  if (!pideAviso && !/[?¿]/.test(crudo) && (n.split(' ').length > 9 || /\b(?:ya|si|no)\s+(?:hay|tienen?|tienes)\b/.test(n))) return null;
  const ids = monedasEnJK(n);
  const m = n.match(/\$\s*(\d+)|(\d+)\s*(?:\$|usd|dolares)/) || n.match(/\b(\d{2,6})\b/);
  return { ids, monto: m ? Number(m[1] || m[2]) : null, futuro, aviso: pideAviso };
}
// Lo guardado en Redis, solo si es de HOY (hora de Ecuador). lado = 'detal' o 'mayor': como esta para ESE bot (26/12). Sin lado, tal cual se guardo:
// e = 'si' si en alguno de los dos hay, y lado = { detal, mayor } solo cuando no son iguales ('' = de ese no han dicho nada).
function monedasDeHoy(crudo, ahora, lado){
  let v = crudo;
  try { if (typeof v === 'string') v = JSON.parse(v); } catch(e){ v = null; }
  const hoy = new Date(ahora - 5 * 3600000).toISOString().slice(0, 10);
  const m = (v && v.dia === hoy && v.m) ? v.m : {};
  if (!lado) return m;
  const out = {};
  for (const id of Object.keys(m)){
    const st = m[id], e = st.lado ? st.lado[lado] : st.e;
    if (e) out[id] = st.lado ? Object.assign({}, st, { e, max: e === 'si' ? st.max : null }) : st;
  }
  return out;
}
// Aplica "hay / no hay ... al detal (o al mayor)" a lo que ya estaba anotado de esa moneda. apagada = en la hoja estaba en No: el otro lado sigue sin haber.
function anotaLadoJK(a, d, ahora, apagada){
  const prev = a ? (a.lado || { detal: a.e, mayor: a.e }) : { detal: apagada ? 'no' : '', mayor: apagada ? 'no' : '' };
  const lado = Object.assign({}, prev, d.lado), si = lado.detal === 'si' || lado.mayor === 'si', nuevo = d.e === 'si' && d.max;
  const st = Object.assign({}, a || {}, { e: si ? 'si' : (lado.detal || lado.mayor), max: !si ? null : nuevo ? d.max : (a && a.e === 'si' && a.max) || null, lado }, d.solo ? { solo: d.solo } : {});
  if (nuevo || !a || a.e !== 'si') st.t = ahora;
  if (lado.detal === lado.mayor) delete st.lado;
  return st;
}
// Como está hoy un país de la hoja: '' (nada dicho, o normal), 'envio', 'recibo', 'no', 'agotado' o 'cerrado' (apagado en la hoja). El efectivo de Venezuela no entra.
function estadoPaisJK(m, pais){
  if (/efectivo/i.test(String(pais || ''))) return '';
  const st = (m || {})[monedasEnJK(pais)[0] || String(pais || '').trim()];
  return !st ? '' : st.e !== 'si' ? st.e : (st.solo || '');
}
// La columna "País activo" de la hoja de tasas (Kelvin, 23/12): [{ nombre, activo }] solo de los que NO estan normales. (estadoActivo: src/motor.js)
function activosDeHojaJK(csv){
  const filas = String(csv || '').split('\n').map(l => { const c = []; let q = false, cur = ''; for (const x of l.trim()){ if (x === '"') q = !q; else if (x === ',' && !q){ c.push(cur); cur = ''; } else cur += x; } c.push(cur); return c; });
  const i = (filas[0] || []).findIndex(h => /activo/i.test(h));
  if (i === -1) return [];
  return filas.slice(1).map(c => ({ nombre: String(c[0] || '').trim(), activo: estadoActivo(c[i]) })).filter(p => p.nombre && p.activo);
}
// Las filas de la hoja con su nombre TAL CUAL esta escrito (para poder cambiarla) y el titulo de la columna. { columna: '' } si no existe.
function filasPaisActivoJK(csv){
  const filas = String(csv || '').split('\n').map(l => { const c = []; let q = false, cur = ''; for (const x of l.replace(/\r$/, '')){ if (x === '"') q = !q; else if (x === ',' && !q){ c.push(cur); cur = ''; } else cur += x; } c.push(cur); return c; });
  const i = (filas[0] || []).findIndex(h => /activo/i.test(h)), k = (filas[0] || []).findIndex(h => /^\s*ciudad/i.test(h));
  if (i === -1) return { columna: '', filas: [] };
  return { columna: filas[0][i], colCiudad: k === -1 ? '' : filas[0][k], filas: filas.slice(1).filter(c => String(c[0] || '').trim()).map(c => ({ crudo: c[0], nombre: c[0].trim(), ciudad: k === -1 ? '' : String(c[k] || '').trim(), activo: estadoActivo(c[i]) })) };
}
// Lo que se dice en el grupo de ordenes tambien CAMBIA la hoja (Kelvin, 23/12: "si hay" -> Si, "no hay" -> No...): lo hace "Avisos: pasar cuentas
// y tasas", y deja en Redis lo que escribio: hoja ('' = Si, 'no', 'envio', 'recibo') y tHoja (cuando). Google tarda unos minutos en publicar
// el cambio: mientras tanto vale lo que se escribio. Despues, si la hoja dice otra cosa, es que la cambiaron a mano: vale la hoja.
const RECIEN_HOJA_MS = 20 * 60000;
function activosAlDiaJK(m, paises, ahora){
  const act = {}, lista = paises || [], ms = ahora || Date.now();
  for (const p of lista) if (p && p.nombre && !/efectivo/i.test(p.nombre)) act[monedasEnJK(p.nombre)[0] || String(p.nombre).trim()] = p.activo || '';
  for (const id of Object.keys(m || {})) if (m[id].tHoja && (!lista.length || ms - m[id].tHoja < RECIEN_HOJA_MS)) act[id] = m[id].hoja || '';
  return act;
}
// Lo dicho HOY en el grupo + lo fijo de la hoja. La hoja solo QUITA: "No" manda siempre ('cerrado'), y si entre las dos no queda ningun lado,
// tambien. pronto = lo apagaron HOY diciendo "no hay" (al cliente se le dice "de momento no tenemos"). sinDecir = nadie dijo hoy que haya
// (la hoja no dice que SI hay moneda). El efectivo de Venezuela va por ciudad: aqui no entra.
function conHojaJK(m, paises, ahora){
  const out = Object.assign({}, m || {}), act = activosAlDiaJK(m, paises, ahora);
  for (const id of Object.keys(out)){
    const st = out[id];
    if (!st.tHoja || (act[id] || '') === (st.hoja || '')) continue;      // cambiaron la hoja a mano despues de decirlo: vale la hoja
    if (st.e === 'no'){ if (!st.lado) delete out[id]; }                    // "no hay al mayor" no se dijo de la hoja
    else if (st.solo){ out[id] = Object.assign({}, st); delete out[id].solo; }
  }
  for (const id of Object.keys(act)){
    const a = act[id], st = out[id], hay = !st || st.e === 'si';
    if (!a) continue;
    if (a === 'envio' && hay && !(st && st.solo === 'recibo')) out[id] = Object.assign({ sinDecir: !st }, st || { e: 'si' }, { solo: 'envio' });
    else if (a === 'recibo' && !(st && st.e === 'si' && st.solo === 'envio')) out[id] = { e: 'si', solo: 'recibo' };
    else out[id] = Object.assign({ e: 'cerrado' }, st && st.e === 'no' && (a === 'no' || st.lado) ? { pronto: true } : {});
  }
  return out;
}
const textoCerrado = (id, st) => st && st.pronto ? 'De momento no tenemos ' + nombreMonedaJK(id) + ', pero sí tendremos 🙏' : 'Por ahora ' + lugarMonedaJK(id) + ' no está disponible 🙏';
const lugarMonedaJK = id => id === 'BINANCE' ? 'USDT' : id === 'ZELLE' ? 'Zelle' : id === 'Dominicana' ? 'República Dominicana' : id;
const textoNoRecibimos = id => 'Por ahora no estamos recibiendo desde ' + lugarMonedaJK(id) + ', solo enviamos hacia allá 🙏';
const textoNoEnviamos = id => 'Por ahora no estamos enviando a ' + lugarMonedaJK(id) + ', solo recibimos desde allá 🙏';
// Lo mismo para la IA del detal (Kelvin, 23/12: "igual que el mayor"). Con "sí hay" normal, o sin nada dicho, no dice nada: '' = como siempre.
function textoMonedasIA(m){
  const L = [];
  for (const id of Object.keys(m || {})){
    const st = m[id], lugar = lugarMonedaJK(id);
    if (st.e === 'si' && st.solo === 'envio') L.push('- ' + lugar + ': SOLO ENVIAMOS HACIA ALLA. Si el cliente quiere pagar, depositar o enviar DESDE ' + lugar + ', o pide la cuenta de ' + lugar + ', NO cotices ni pases cuenta: responde "' + textoNoRecibimos(id) + ' ¿Desde qué otro país puede enviar?". Si quiere enviar HACIA ' + lugar + ' desde otro país, atiéndelo normal.');
    else if (st.e === 'si' && st.solo === 'recibo') L.push('- ' + lugar + ': SOLO RECIBIMOS DESDE ALLA. Si el cliente quiere enviar HACIA ' + lugar + ', NO cotices: responde "' + textoNoEnviamos(id) + '". Si paga DESDE ' + lugar + ' hacia otro país, atiéndelo normal.');
    else if (st.e === 'cerrado') L.push('- ' + lugar + ': NO DISPONIBLE POR AHORA, ni para enviar ni para recibir. NO cotices, NO des la tasa ni pases su cuenta: responde "' + textoCerrado(id, st) + '". Si ya había pagado, atiéndelo normal.');
    else if (st.e === 'no') L.push('- ' + lugar + ': AHORITA NO HAY ' + nombreMonedaJK(id) + ' para enviar. Si pregunta si hay o si estamos trabajando con eso, responde "De momento no tenemos ' + nombreMonedaJK(id) + ', pero sí tendremos 🙏". Si pide la tasa o un monto hacia ' + lugar + ', cotiza y agrega "Ahorita estamos esperando moneda 🙏".');
    else if (st.e === 'agotado') L.push('- ' + lugar + ': POR HOY YA NO HAY ' + nombreMonedaJK(id) + ' para enviar. Si pregunta si hay, responde "Por hoy ya no hay ' + nombreMonedaJK(id) + ' 🙏". Si pide la tasa o un monto hacia ' + lugar + ', cotiza y agrega eso mismo.');
  }
  return L.length ? 'COMO ESTAN HOY ESTOS PAISES (lo dijo el equipo HOY y MANDA sobre la regla DISPONIBILIDAD, la lista de tasas y los ejemplos; si el mensaje trae "[ESTADO DE LA OPERACION: ...]", manda esa nota):\n' + L.join('\n') : '';
}
