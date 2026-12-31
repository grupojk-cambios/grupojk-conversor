// ===== LA CUENTA DE HOY, DICHA EN AVISOS (Kelvin, 22/12) =====
// UNICO sitio: cuenta_hoy_jk.js (necesita disponibilidad_jk.js). Lo copian el bot principal (para dejar pasar el mensaje) y "Avisos: pasar
// cuentas y tasas" (para entenderlo y anotarlo). "hoy pasa la internacional de Darío" -> ese dia el MAYOR da esa cuenta y no la del turno.
// Se guarda en Redis con las monedas (monedasJK): { dia, m, cuentas: { ecuador: { id } } }. Lo aplica el bloque "CUENTAS con ROTACION
// DIARIA" (build_ia_atencion.ps1), que copian el mayor y avisos. Al otro dia no vale: sigue el turno de la hoja. El detal no cambia.
const BANCOS_CUENTA_JK = 'internacional|pichincha|guayaquil|pacifico|produbanco|austro|jep|azuayo|23 de julio|machala|mutualista|bolivariano|solidario|loja|bancolombia|nequi|davivienda|scotiabank|interbank|bcp|bbva|yape|banesco|mercantil|provincial';
const PAISES_CUENTA_JK = 'ecuador|peru|colombia|venezuela|argentina|chile|brasil|bolivia|uruguay|paraguay|mexico|panama';
// { pais, buscar: ['internacional', 'dario'] }, { quitar: true, pais } ("hoy pasa la que toca"), { duda: 'texto' } o null si no era esto.
function dichoCuentaHoy(texto){
  const crudo = String(texto || '').trim();
  if (!crudo || crudo.length > 160 || /[?¿$]/.test(crudo)) return null;
  const s = llanoMonedaJK(crudo).replace(/:/g, ' es ').replace(/[^a-z0-9]+/g, ' ').trim()
    .replace(/^(?:(?:hola|buenas|buenos|buen|dias?|tardes?|noches?|bot|jk|mira|oye|ok|listo|por favor|porfa|anota|que)\s+)+/, '');
  const V = '(?:pasa|pasas|pases|uses|des|mandes|pasale|pasales|pase|pasen|pasar|pasemos|pasamos|usa|usas|use|usen|usar|usemos|usamos|da|dale|dales|den|demos|damos|manda|mandales|manden|pon|ponga|pongan|va|toca)';
  const ART = '(?=(?:la|el|las|solo|cuenta|a los clientes|en el mayor|en mayor|' + BANCOS_CUENTA_JK + ')\\b)';
  const formas = [
    '^(?:para |por |solo )?(DIA)(?: en el mayor| al mayor)?(?: solo)? (?:no )?' + V + ' ' + ART + '(.+)$',
    '^(?:no )?' + V + ' (?:para |por |solo )?(DIA) ' + ART + '(.+)$',
    '^(?:la )?cuenta (?:mayor )?(?:de |para |del dia de )(DIA)(?: (?:de |en |para )?(?:' + PAISES_CUENTA_JK + '))?(?: mayor)? (?:es|va|sera|va a ser) (.+)$',
    '^(?:cambia|cambiar|cambien|cambiame) la cuenta (?:de |para )(DIA)(?: (?:de |en )?(?:' + PAISES_CUENTA_JK + '))? (?:por|a|para) (.+)$',
    '^(?:no )?(?:usa|usen|usar|usemos|usamos|pon|pongan) (la .+?) (?:para |por |solo )*(DIA)$',
    '^(?:no )?' + V + ' (la (?!cuenta\\b).+?) (?:para |por |solo )*(DIA)$'
  ];
  let resto = '', dia = '';
  for (const f of formas){
    const m = s.match(new RegExp(f.replace('DIA', 'hoy|manana')));
    if (!m) continue;
    const alReves = /^(?:hoy|manana)$/.test(m[2]);
    dia = alReves ? m[2] : m[1]; resto = alReves ? m[1] : m[2];
    break;
  }
  if (!resto) return null;
  const mp = s.match(new RegExp('\\b(' + PAISES_CUENTA_JK + ')\\b'));
  const pais = mp ? mp[1] : 'ecuador';
  const conBanco = new RegExp('\\b(?:' + BANCOS_CUENTA_JK + ')\\b').test(resto);
  const quitar = /^(?:la )?(?:cuenta )?(?:que (?:toca|tocaba|va|corresponde)|normal|del turno|de turno|de siempre|de la hoja)(?: (?:de|en|para) \w+)?(?: hoy)?$/.test(resto.trim());
  if (!quitar && !conBanco && !/\bcuenta\b|\btermina/.test(s)) return null;
  // una charla del trabajo con el nombre de un banco no es esto ("hoy va la plata al pichincha", "hoy pasa el cliente")
  if (/\b(?:plata|dinero|clientes? (?:a|por|de)|cobr\w+|retir\w+|rst|rct|pedidos?|pago|pagos|comprobante|tasas?|deposit\w+|transfer\w+|detal)\b/.test(resto.replace(/a los clientes/g, ' '))){
    return /\bdetal\b/.test(resto) && (conBanco || /\bcuenta\b/.test(s)) ? { duda: 'Por aquí solo puedo cambiar la cuenta del *mayor*. La del detal se cambia en la hoja.' } : null;
  }
  const buscar = resto.replace(new RegExp('\\b(?:' + PAISES_CUENTA_JK + ')\\b', 'g'), ' ')
    .replace(/\b(?:a los clientes|a nombre|la|el|las|los|de|del|en|por|para|con|a|que|es|y|solo|cuentas?|hoy|mayor|banco|coop|cooperativa|nombre|titular|termina\w*|numero|esa|esta|porfa|favor|bot|gracias|ya|ahora)\b/g, ' ').trim().split(/\s+/).filter(Boolean);
  if (!quitar && (!buscar.length || buscar.length > 6 || buscar.some(w => /^\d+$/.test(w) && w !== '23' && w.length < 3))) return null;
  if (/^no\b|\b(?:hoy|manana)(?: solo)? no\b|\bno\b/.test(s)) return { duda: 'Dime cuál paso en su lugar. Ej.: *hoy pasa la internacional de Darío*. Si esa cuenta ya no sirve, ponla en NO en la hoja.' };
  if (dia === 'manana') return { duda: 'Solo puedo cambiar la cuenta del mismo día. Escríbemelo mañana: *hoy pasa la…*' };
  return quitar ? { quitar: true, pais } : { pais, buscar };
}
// ===== "ESTA NO, USEMOS LA DE AYER" (Kelvin, 29/12) ===== lo que Carolina (o Kelvin en ese chat) escribe por privado, con o sin citar la cuenta.
// { ayer: true }, { buscar: ['internacional'] } (por banco o titular; la fila la busca "Grupos de Operadoras") o { duda: true } ("no usemos la de
// ayer"); rechaza = ademas dijo que la de ahora no va. null = no era esto y sigue como siempre ("Pásame la cuenta por favor").
const AYER_CUENTA_JK = '(?:la (?:misma )?(?:cuenta )?|(?:la )?misma (?:cuenta )?)(?:(?:que usamos|que usaste|que pasaste|que pasamos) |de |del dia de )ayer';
function pideCuentaPrivadoJK(texto){
  const crudo = String(texto || '').trim();
  if (!crudo || crudo.length > 160 || /[?¿$]/.test(crudo)) return null;
  // "no," con coma (o en su propio renglon) rechaza la de ahora; "no usemos la de ayer" es otra cosa
  const s = llanoMonedaJK(crudo.replace(/^\s*no\s*[,.;:\n]+/i, 'esta no ')).replace(/[^a-z0-9]+/g, ' ').trim()
    .replace(/^(?:(?:hola|buenas|buenos|buen|dias?|tardes?|noches?|bot|jk|mira|oye|ok|listo|porfa|por favor)\s+)+/, '');
  if (/\bdetal\b/.test(s) || new RegExp('\\b(?:' + PAISES_CUENTA_JK.replace('ecuador|', '') + ')\\b').test(s)) return null;
  const NO = '(?:no )?(?:esta|esa|ese|este) (?:cuenta )?(?:ya )?no(?: (?:sirve|va|es))?', con = (r, rechaza) => rechaza ? Object.assign(r, { rechaza: true }) : r;
  const V = '(?:usemos|usamos|usa|use|usen|usar|pasa|pasame|pase|pasemos|manda|mandame|dame|da|demos|pon|ponga|pongamos|deja|deje|dejemos|repite|repitamos|repetimos|repetir|quiero|(?:sigamos|seguimos|vamos|quedemos) con)';
  const AYER = AYER_CUENTA_JK;
  const m = s.match(new RegExp('\\b' + V + ' (?:hoy |otra vez |de nuevo |mejor )?' + AYER + '\\b'));
  if (m){
    const antes = s.slice(0, m.index).trim(), rechaza = new RegExp('(?:^|\\b)' + NO + '\\b').test(antes);
    return /\b(?:no|ni|nunca)$/.test(antes) && !new RegExp(NO + '$').test(antes) ? { duda: true } : con({ ayer: true }, rechaza);
  }
  const solo = s.match(new RegExp('^(' + NO + ' )?(?:hoy )?(?:mejor )?' + AYER + '(?: (?:hoy|mejor|porfa|por favor|gracias|otra vez|de nuevo))*$'));
  if (solo) return con({ ayer: true }, !!solo[1]);
  // "usemos la internacional", "esta no, pasa la de Rosita". Con pasa / dame sin rechazar la de ahora no se toma: puede ser que solo la pide.
  const b = s.match(new RegExp('^(' + NO + ' )?(?:hoy )?(?:mejor )?(usemos|usamos|usa|use|usar|pon|pongamos|pasa|pasame|pasemos|manda|mandame|dame) (?:hoy )?(la .+)$'));
  if (!b || (!b[1] && !/^(?:us|pon)/.test(b[2]))) return null;
  const banco = new RegExp('\\b(?:' + BANCOS_CUENTA_JK + ')\\b').test(b[3]), deQuien = b[3].match(/^la (?:cuenta )?(?:de |a nombre de |que termina )(.+)$/);
  if (!banco && !deQuien) return null;
  const d = dichoCuentaHoy('hoy pasa ' + (banco ? b[3] : 'la cuenta de ' + deQuien[1]));
  return d && d.buscar && (banco || d.buscar.length <= 3) ? con({ buscar: d.buscar }, !!b[1]) : null;
}
// ===== "USEMOS LA CUENTA DE AYER" EN EL GRUPO DE ORDENES (Kelvin, 29/12) ===== lo mismo, pero ahi se habla de todo: tiene que ser el mensaje
// entero, no una pregunta ni un cuento ("ya pasé la de ayer"). "pásame / dame / la cuenta de ayer" es pedir verla: no es esto.
// { ayer: true }, { duda: true } ("no usemos la de ayer") o null. citado = lo que cita: si no es de una cuenta, hay que decir "cuenta".
function pideAyerOrdenesJK(texto, citado){
  const crudo = String(texto || '').trim();
  if (!crudo || crudo.length > 160 || /[?¿$]/.test(crudo) || /(?:pas|us|dej|mand|repet)[éí](?![a-záéíóúñ])/i.test(crudo)) return null;
  const s = llanoMonedaJK(crudo.replace(/^\s*no\s*[,.;:\n]+/i, 'esta no ')).replace(/[^a-z0-9]+/g, ' ').trim()
    .replace(/^(?:(?:hola|buenas|buenos|buen|dias?|tardes?|noches?|bot|jk|mira|oye|ok|listo|porfa|por favor)\s+)+/, '');
  if (/\b(?:detal|tasas?|pizarra|precios?)\b/.test(s) || new RegExp('\\b(?:' + PAISES_CUENTA_JK.replace('ecuador|', '') + ')\\b').test(s)) return null;
  if (citado && !/cuenta/i.test(citado) && !/\bcuenta\b/.test(s)) return null;
  const ANTES = '^((?:no )?(?:esta|esa|ese|este) (?:cuenta )?(?:ya )?no(?: (?:sirve|va|es))? )?(?:(?:para|por|solo|hoy|mejor|entonces|bueno|ahora|vamos a|hay que|quiero que) )*';
  const V = '(?:usemos|usamos|usa|usas|use|uses|usen|usar|pasa|pasas|pase|pases|pasen|pasar|pasemos|pasamos|pasale|pasales|dale|dales|den|demos|damos|mandales|pon|ponga|pongan|pongamos|poner|va|deja|deje|dejen|dejemos|repite|repitan|repitamos|repetimos|repetir|(?:sigamos|seguimos|sigue|sigan|vamos|quedemos) con)';
  const FIN = '(?: (?:hoy|mejor|porfa|por favor|gracias|otra vez|de nuevo|nuevamente|para|por|solo|en|al|el|mayor|de|ecuador|a los clientes))*(?: (?:que|porque|ya que|pues) .*)?$';
  const es = f => s.match(new RegExp(ANTES + f + FIN)), r = m => m[1] ? { ayer: true, rechaza: true } : { ayer: true };
  if (new RegExp('^(?:hoy )?(?:no|ni|nunca) (?:hoy )?' + V + ' (?:hoy )?' + AYER_CUENTA_JK + '\\b').test(s)) return { duda: true };
  const m = es(V + ' (?:hoy |otra vez |de nuevo |mejor )?' + AYER_CUENTA_JK) || es('(?:cambia|cambien|cambiar|cambiame) la cuenta (?:de hoy )?(?:por|a) ' + AYER_CUENTA_JK) || es('la cuenta (?:de |para )hoy (?:es|va|sera|va a ser) ' + AYER_CUENTA_JK);
  if (m) return r(m);
  const solo = es(AYER_CUENTA_JK);      // sin verbo solo vale "la misma de ayer", "hoy la de ayer" o "esta no, la de ayer"
  return solo && (solo[1] || /\bmisma\b/.test(s) || /^(?:mejor )?hoy\b/.test(s)) ? r(solo) : null;
}
// Lo anotado hoy (hora de Ecuador); lo de otro dia no vale.
function cuentasFijadasHoy(crudo, ahora){
  let v = crudo;
  try { if (typeof v === 'string') v = JSON.parse(v); } catch(e){ v = null; }
  return (v && v.dia === new Date(ahora - 5 * 3600000).toISOString().slice(0, 10) && v.cuentas) ? v.cuentas : {};
}
// Las filas de la hoja que tienen TODAS las palabras que dijeron (banco, tipo, titular o el final del numero).
function buscarCuentaJK(filas, buscar){
  const numero = c => { const m = String(c.Datos || '').match(/\d[\d\s-]{4,}\d/); return m ? m[0].replace(/\D/g, '') : ''; };
  const esta = (c, w) => {
    if (/^\d+$/.test(w) && w !== '23') return numero(c).endsWith(w);
    const palabras = llanoMonedaJK(c.Metodo + ' ' + c.Datos).split(/[^a-z0-9]+/), x = w.length > 4 ? w.replace(/s$/, '') : w;
    return palabras.some(p => p === x || (x.length >= 4 && p.indexOf(x) === 0));
  };
  let r = filas.filter(c => buscar.every(w => esta(c, w)));
  // "la pichincha" es el Banco Pichincha; la Mutualista hay que nombrarla
  if (buscar.indexOf('mutualista') === -1){ const sin = r.filter(c => !/mutualista/i.test(c.Metodo)); if (sin.length) r = sin; }
  return r;
}
// "*Banco Inventado Ahorro* · Titular Prueba · termina en 1234"
function nombreCuentaJK(c){
  const m = String(c.Datos || '').match(/\d[\d\s-]{4,}\d/), met = llanoMonedaJK(c.Metodo);
  const titular = String(c.Datos || '').split('\n').map(l => l.replace(/[*_]/g, '').replace(/^\s*titular:?\s*/i, '').trim())
    .find((l, i) => i > 0 && /^[A-Za-zÁÉÍÓÚÑÜáéíóúñü. ]+$/.test(l) && l.split(' ').length >= 2 && !/cuenta|concepto|motivo|contact|banco|coop|ahorro|corriente|mutualista|valida|válida/i.test(l) && met.indexOf(llanoMonedaJK(l)) === -1);
  return '*' + String(c.Metodo || c.Pais).trim() + '*' + (titular ? ' · ' + titular : '') + (m ? ' · termina en ' + m[0].replace(/\D/g, '').slice(-4) : '');
}
