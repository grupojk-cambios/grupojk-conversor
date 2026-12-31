// ===== HISTORIAL DE LAS TASAS VENDIDAS (23/12, Kelvin: "a que tasa vendi el 12 de diciembre") =====
// UNICO sitio: historial_tasas.js. Lo copian al construirse:
//   - "Historial de tasas" (build_historial_tasas.ps1): filasDeHojaHT + cambiosHT, para guardar en la tabla historial_tasas;
//   - "Avisos: pasar cuentas y tasas" (build_avisos_cuentas.ps1): pideHistorialHT (entender) + responderHistorialHT (contestar).
// Las tasas son desde Ecuador (1$ = ...), sacadas con el motor de la app. Las de recibir van igual: cuanto de esa moneda es 1$.
const INICIO_HT = '2026-12-10';          // antes de este dia no hay nada guardado
const limpioHT = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const numHT = v => (v === null || v === undefined || v === '' || !isFinite(Number(v))) ? null : Math.round(Number(v) * 10000) / 10000;
const CAMPOS_HT = ['envio_nuevo', 'recibo_nuevo', 'tasa_detal', 'tasa_detal_vip', 'tasa_mayor_cuenta', 'tasa_mayor_rst', 'tasa_mayor_1000', 'tasa_recibo_detal', 'tasa_recibo_mayor'];

// ---------- guardar ----------
// Una fila por pais o moneda de la hoja, con lo mismo que da la app. 'motor' = las funciones de src/motor.js.
function filasDeHojaHT(paises, motor){
  const ecuador = paises.find(x => motor.esEcuador(x));
  if (!ecuador) return [];
  const par = (a, b, modo) => { const v = motor.calcularConversion(a, b, 1, paises, modo); return isFinite(v) && v > 0 ? v : null; };
  // (23/12, Kelvin) Un estado de Venezuela sale dos veces si entrega en dos ciudades (Mérida centro y El Vigía): se distinguen por la columna Ciudades.
  const ciudadHT = c => String(c || '').replace(/\s*(?:\+|\(|\bdomicilio|\bgratis)[^,;/]*/gi, '').trim();      // "Acarigua +3$ domicilio" -> "Acarigua"
  const veces = {}, nombres = {};
  for (const x of paises) veces[limpioHT(x.nombre)] = (veces[limpioHT(x.nombre)] || 0) + 1;
  const nombreHT = x => {
    if (veces[limpioHT(x.nombre)] < 2) return x.nombre;
    const base = String(x.nombre).trim() + (limpioHT(ciudadHT(x.ciudades)) ? ' (' + ciudadHT(x.ciudades) + ')' : ''), k = limpioHT(base);
    nombres[k] = (nombres[k] || 0) + 1;
    return nombres[k] > 1 ? base + ' ' + nombres[k] : base;
  };
  const filas = [];
  for (const x of paises){
    if (motor.esEcuador(x)) continue;
    const envio = numHT(x.tasaProveedorEnvio) || null, recibo = numHT(x.tasaProveedorRecibo) || null;      // la hoja vacia llega como 0
    if (!(envio > 0) && !(recibo > 0)) continue;
    const sale = (modo, tiene) => envio > 0 && tiene ? numHT(par(ecuador, x, modo)) : null;
    const entra = modo => { const v = recibo > 0 ? par(x, ecuador, modo) : null; return v ? numHT(1 / v) : null; };
    filas.push({ pais: nombreHT(x), envio_nuevo: envio, recibo_nuevo: recibo,
      tasa_detal: sale('detal', true), tasa_detal_vip: sale('vip', motor.tieneTasaVIP(x)), tasa_mayor_cuenta: sale('mayor', true),
      tasa_mayor_rst: sale('mayor_rst', motor.tieneTasaMayorRST(x)), tasa_mayor_1000: sale('mayor_volumen', motor.tieneTasaMayorVolumen(x)),
      tasa_recibo_detal: entra('detal'), tasa_recibo_mayor: entra('mayor') });
  }
  return filas;
}
const masNuevaHT = (a, b) => String(a.creado).localeCompare(String(b.creado)) || Number(a.id) - Number(b.id);
// Lo que hay que guardar: solo lo que cambio desde lo ultimo guardado de ese pais; en la foto del cierre, todo.
function cambiosHT(filas, previas, foto, ahora){
  const ultima = {};
  for (const f of previas.filter(x => x && x.pais).sort(masNuevaHT)) ultima[limpioHT(f.pais)] = f;
  const ec = new Date(ahora - 5 * 3600000), out = [];
  for (const f of filas){
    const u = ultima[limpioHT(f.pais)];
    // Recien cambiada por Telegram: la hoja publicada tarda unos minutos y todavia puede traer la tasa vieja. Se mira en la otra vuelta.
    if (u && u.fuente === 'telegram_tasas' && ahora - Date.parse(u.creado) < 15 * 60000) continue;
    // Las filas de Telegram no traen las tasas de recibir: que falten no es un cambio.
    const igual = u && CAMPOS_HT.every(c => (/^tasa_recibo/.test(c) && numHT(u[c]) === null) || (numHT(u[c]) || null) === (numHT(f[c]) || null));
    if (igual && !foto) continue;
    out.push(Object.assign({ dia: ec.toISOString().slice(0, 10), hora_ec: ec.toISOString().slice(11, 16) }, f, {
      envio_anterior: u ? numHT(u.envio_nuevo) : null, recibo_anterior: u ? numHT(u.recibo_nuevo) : null,
      actualizado_por: 'Revisión automática', fuente: foto ? 'foto_cierre' : 'revision_hoja' }));
  }
  return out;
}

// ---------- entender la pregunta ---------- (usa palabrasP, rangoPregunta y hoyEc de avisos_preguntas.js)
const PAISES_HT = [
  ['efectivo venezuela', 'efectivo(?: (?:de |en )?venezuela)?'], ['venezuela', 'venezuela|vzla|bs|bolivar(?:es)?'], ['colombia', 'colombia|colombianos?|cop'],
  ['peru', 'peru|peruanos?|sol(?:es)?|pen'], ['ecuador', 'ecuador'], ['chile', 'chile|chilenos?|clp'], ['argentina', 'argentina|argentinos?|ars'],
  ['mexico', 'mexico|mexicanos?|mxn'], ['brasil', 'brasil|brazil|reales|brl'], ['europa', 'europa|euros?'], ['zelle', 'zelle'], ['usdt', 'usdt|binance'],
  ['panama', 'panama'], ['dominicana', '(?:republica )?dominicana'], ['uruguay', 'uruguay'], ['paraguay', 'paraguay|guaranies'], ['bolivia', 'bolivia|bolivianos?'],
  ['costa rica', 'costa rica'], ['nicaragua', 'nicaragua'], ['honduras', 'honduras'], ['guatemala', 'guatemala'], ['cuba', 'cuba'], ['eeuu', 'eeuu|estados unidos'],
];
const RELLENO_HT = new Set(('y e a al el la los las lo de del en para por con que cual fue es era hoy ayer antier anteayer dia dias semana mes pasado pasada esta este bot ok dame dime pero no digo '
  + 'mayor detal detalle rst imagen imagenes foto fotos damela damelas pasamela mandamela mandame pasame enviamela quiero tambien porfa lunes martes miercoles jueves viernes sabado domingo enero febrero marzo abril mayo junio julio agosto septiembre setiembre octubre noviembre diciembre').split(' '));
// null si no lo pide; rango null = falta el dia. 'antes' = la consulta anterior del historial (10 min), para "¿y el 11?", "¿y a Colombia?", "¿y al mayor?".
function pideHistorialHT(texto, ahora, antes){
  const crudo = String(texto || '');
  const MES = { ene: 'enero', feb: 'febrero', mar: 'marzo', abr: 'abril', may: 'mayo', jun: 'junio', jul: 'julio', ago: 'agosto', sep: 'septiembre', sept: 'septiembre', oct: 'octubre', nov: 'noviembre', dic: 'diciembre' };
  const conFecha = crudo.replace(/\b(\d{1,2})-(\d{1,2})(?:-(\d{2,4}))?\b/g, (x, d, m, a) => d + '/' + m + (a ? '/' + a : ''))
    .replace(/\b(\d{1,2})\s+(?:de\s+)?(ene|feb|mar|abr|may|jun|jul|ago|sept?|oct|nov|dic|enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre)\b/gi,
      (x, d, m) => d + ' de ' + (MES[m.toLowerCase()] || m));
  const t = palabrasP(conFecha), hoy = hoyEc(ahora), r = rangoPregunta(conFecha, ahora);
  let resto = t;
  const paises = [];
  for (const [canon, rx] of PAISES_HT){
    const re = new RegExp(' (?:' + rx + ')(?= )', 'g');
    if (re.test(resto)){ paises.push(canon); resto = resto.replace(re, ' '); }
  }
  // (30/12) "dame las tasas que tenia hoy antes de poner no hay": lo de despues de "antes de" no cambia lo que piden
  const tt = t.replace(/ (?:antes (?:de|que)|cuando|aunque) .*$/, ' ');
  // (30/12) la foto de la Pizarra Global de ese dia: "dame la imagen de hoy al detal", "la imagen de las tasas del 28"
  const imagen = /\b(?:imagen(?:es)?|fotos?)\b/.test(t) && !/\b(?:depositos?|comprobantes?|vouchers?|captur\w*|captures?|cliente\w*|pagos?|transferencias?|logos?|stickers?|si hay|cierre|apertura|horarios?|promo\w*)\b/.test(tt);
  const may = /\b(?:mayor|mayorista|rst)\b/.test(t), det = /\bdetal(?:le)?\b/.test(t), modo = may === det ? '' : may ? 'mayor' : 'detal';
  const sale = (rango, ps, m) => Object.assign({ rango: { desde: rango.desde, hasta: rango.hasta }, paises: ps, modo: m }, imagen ? { imagen: true } : {});
  const vendi = /\b\w?vend(?:i|io|imos|iste|ieron|iamos|ia)\b/.test(t);
  const tema = /\b(?:tasas?|pizarra)\b/.test(t) || (/\ba (?:como|cuanto|que precio)\b/.test(t) && (vendi || /\b(?:estaba|estuvo)\b/.test(t)))
    || (imagen && (r.dicho || !!modo) && resto.trim().split(' ').length <= 12);
  // lo que es de contabilidad, una orden o una queja no es esto
  const otra = /\b(?:ganan\w*|ganam\w*|gast\w*|sald\w*|deud\w*|deb\w+|nominas?|sueldos?|cuentas?|operaciones|pedidos?|rst cobrados|cambia\w*|actualiza\w*|pon(?:er|le|la)?|borra\w*|corrig\w*)\b/.test(tt)
    || /(?<! a) cuant[oa]s? (?:se |nos )?(?:vend\w+|gan\w+|hay|quedan?)\b/.test(tt);
  if (tema && !otra){
    const pasado = vendi || /\b(?:estaba|estuvo|estuvieron|teniamos|tenia|tuvimos|dimos|dabamos|fue|fueron|era|eran|manejamos|usamos|use|publicamos|publique|pusimos|puse|quedo|cerro|cerramos|hubo)\b/.test(t);
    if (r.dicho && (r.desde < hoy || pasado)) return sale(r, paises, modo);
    if (imagen) return sale(r, paises, modo);      // sin decir el dia, la de hoy
    // (30/12) "dame las tasas de hoy": todas. Con un pais ("tasa de hoy Colombia") sigue siendo la tasa de ahora.
    if (r.dicho && !paises.length && /\b(?:tasas|historial)\b/.test(t) && !/[$%]|\d{3,}/.test(crudo)) return sale(r, paises, modo);
    if (!r.dicho && /\bhistorial\b/.test(t)) return sale({ desde: masDias(hoy, -6), hasta: hoy }, paises, modo);
    // "¿a qué tasa vendí los bolívares?" sin decir el dia
    if (!r.dicho && vendi) return antes && antes.rango ? sale(antes.rango, paises.length ? paises : antes.paises, modo || antes.modo) : { rango: null, paises, modo };
    return null;
  }
  if (!antes || otra || /[$%]|\d{4,}(?!\s*$)/.test(crudo)) return null;
  const palabras = resto.trim().split(' ').filter(Boolean);
  if (palabras.length > 8 || !(r.dicho || paises.length || modo || imagen) || !palabras.every(w => RELLENO_HT.has(w) || /^[\d/]+$/.test(w))) return null;
  if (!r.dicho && (/\d/.test(t) || !antes.rango)) return null;
  const sigue = sale(r.dicho ? r : antes.rango, paises.length ? paises : antes.paises, modo || antes.modo);
  return antes.imagen ? Object.assign(sigue, { imagen: true }) : sigue;      // "¿y la de ayer?" despues de una imagen: otra imagen
}

// ---------- contestar ----------
const DIAS_HT = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const MESES_HT = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const fechaHT = iso => { const d = new Date(iso + 'T00:00:00Z'); return DIAS_HT[d.getUTCDay()] + ' ' + d.getUTCDate() + ' de ' + MESES_HT[d.getUTCMonth()]; };
// Las de recibir: las de esa fila o, si la cambiaron por Telegram (no las trae), las ultimas que se guardaron.
const reciboHT = (todas, u) => numHT(u.tasa_recibo_detal) || numHT(u.tasa_recibo_mayor) || u.fuente !== 'telegram_tasas' ? u
  : todas.filter(f => masNuevaHT(f, u) <= 0 && (numHT(f.tasa_recibo_detal) || numHT(f.tasa_recibo_mayor))).pop() || u;
// (30/12, Kelvin: "que me de la imagen tal cual como si la descargara") Lo que sale en la foto de la Pizarra Global de ese dia: los mismos paises,
// orden, bandera y minimo de la app, con lo ultimo guardado hasta ese dia. No mira "País activo": sirve con todo apagado.
// Devuelve [[pais, codigo, bandera, minimo, envio, recibo, vip, comisionVip, rst, mil], ...] (asi lo lee src/datosFoto.js).
function filasFotoHT(p, filas, modo, paisesHoja, motor){
  const may = modo === 'mayor', dia = p.rango.hasta, out = [];
  for (const x of paisesHoja){
    if (motor.isCajaDolar(x)) continue;
    const suyas = filas.filter(f => f && f.pais && f.dia <= dia && limpioHT(f.pais) === limpioHT(x.nombre)).sort(masNuevaHT), u = suyas[suyas.length - 1];
    if (!u) continue;
    const r = reciboHT(suyas, u), envio = numHT(may ? u.tasa_mayor_cuenta : u.tasa_detal) || 0, recibo = numHT(may ? r.tasa_recibo_mayor : r.tasa_recibo_detal) || 0;
    if (!envio && !recibo) continue;
    const pedidos = (p.paises || []).filter(z => z !== 'ecuador');
    if (pedidos.length && !pedidos.some(z => (' ' + limpioHT(x.nombre) + ' ').includes(' ' + z + ' '))) continue;
    out.push([x.nombre, x.codigo || '', x.iso2 || '', x.montoMinimo || 20, envio, recibo, may ? 0 : numHT(u.tasa_detal_vip) || 0, motor.obtenerComisionVIP(x), may ? numHT(u.tasa_mayor_rst) || 0 : 0, may ? numHT(u.tasa_mayor_1000) || 0 : 0]);
  }
  return out;
}
const APP_HT = 'https://grupojk-cambios.github.io/grupojk-conversor/';
// Las tasas van dentro del enlace, despues del #: no salen del telefono de quien lo abre. vista 'foto' = para descargar; 'imagen' = la que se fotografia.
function enlaceFotoHT(vista, dia, modo, filasF){
  const bytes = encodeURIComponent(JSON.stringify({ d: dia, m: modo, f: filasF })).replace(/%([0-9A-F]{2})/g, (x, h) => String.fromCharCode(parseInt(h, 16))), L = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  let s = '';
  for (let i = 0; i < bytes.length; i += 3){
    const a = bytes.charCodeAt(i), b = bytes.charCodeAt(i + 1), c = bytes.charCodeAt(i + 2);
    s += L[a >> 2] + L[((a & 3) << 4) | (b >> 4)] + (isNaN(b) ? '' : L[((b & 15) << 2) | (c >> 6)]) + (isNaN(b) || isNaN(c) ? '' : L[c & 63]);
  }
  return APP_HT + '#/' + vista + '/' + s;
}
const cortaHT = iso => iso.slice(8, 10) + '/' + iso.slice(5, 7);
function responderHistorialHT(p, filas, formato){
  const { desde, hasta } = p.rango, unDia = desde === hasta;
  const cual = unDia ? fechaHT(desde) : 'del ' + cortaHT(desde) + ' al ' + cortaHT(hasta);
  if (hasta < INICIO_HT) return 'No tengo tasas de ' + (unDia ? 'ese día (' + cual + ')' : 'esas fechas') + '. El historial empieza el ' + fechaHT(INICIO_HT) + ' de ' + INICIO_HT.slice(0, 4) + '.';
  if (filas.some(f => f && f.error)) return '⚠️ No pude leer el historial de tasas ahorita. Pregúntame otra vez en un minuto.';
  const n = v => { const x = numHT(v); return x > 0 ? formato(x) : ''; };
  const suelto = p.modo !== 'detal' && p.modo !== 'mayor';
  const texto = (f, largo) => {
    const L = [];
    if (suelto || p.modo === 'detal'){
      if (n(f.tasa_detal)) L.push('detal *' + n(f.tasa_detal) + '*');
      if (largo && n(f.tasa_detal_vip)) L.push('VIP ' + n(f.tasa_detal_vip));
    }
    if (suelto || p.modo === 'mayor'){
      if (n(f.tasa_mayor_cuenta)) L.push('mayor *' + n(f.tasa_mayor_cuenta) + '*');
      if (n(f.tasa_mayor_rst)) L.push('RST ' + n(f.tasa_mayor_rst));
      if (n(f.tasa_mayor_1000)) L.push('1000$+ ' + n(f.tasa_mayor_1000));
    }
    return L.join(' · ');
  };
  const corto = f => {      // en la lista de todos los paises: "recibo 3731,86 / 3587,47"
    const d = suelto || p.modo === 'detal' ? n(f.tasa_recibo_detal) : '', m = suelto || p.modo === 'mayor' ? n(f.tasa_recibo_mayor) : '';
    return d || m ? ' · recibo ' + [d, m].filter(Boolean).join(' / ') : '';
  };
  const recibir = f => {
    const d = suelto || p.modo === 'detal' ? n(f.tasa_recibo_detal) : '', m = suelto || p.modo === 'mayor' ? n(f.tasa_recibo_mayor) : '';
    return d || m ? 'recibiendo de allá: ' + [d && 'detal *' + d + '*', m && 'mayor *' + m + '*'].filter(Boolean).join(' · ') : '';
  };
  const porPais = {};
  for (const f of filas.filter(x => x && x.pais && x.dia <= hasta).sort(masNuevaHT)) (porPais[limpioHT(f.pais)] = porPais[limpioHT(f.pais)] || []).push(f);

  // que paises: los que nombro (o la ciudad de Venezuela en efectivo); Ecuador es el origen de siempre
  // lo guardado antes de separar las ciudades no se repite si ya esta con su ciudad
  const claves = Object.keys(porPais).filter(k => porPais[k].some(f => f.dia >= desde) || !Object.keys(porPais).some(o => /efectivo ven/.test(k) && o.startsWith(k + ' '))), dicho = ' ' + limpioHT(p.texto) + ' ';
  const pedidos = (p.paises || []).filter(x => x !== 'ecuador');
  // "tasa de El Vigía ayer": por la ciudad, y si no por el estado ("Merida-Efectivo Venezuela (El Vigía)")
  const dice = x => limpioHT(x) !== '' && dicho.includes(' ' + limpioHT(x) + ' ');
  const nombreDe = k => String(porPais[k][porPais[k].length - 1].pais), enEfectivo = claves.filter(k => /efectivo ven/.test(k));
  const porCiudad = enEfectivo.filter(k => ((nombreDe(k).match(/\(([^)]*)\)/) || ['', ''])[1]).split(/[,;/]/).some(dice));
  const ciudades = porCiudad.length ? porCiudad : enEfectivo.filter(k => dice(nombreDe(k).replace(/[\s-]*efectivo ven.*$/i, '')));
  const suyas = x => x === 'efectivo venezuela' ? (ciudades.length ? ciudades : claves.filter(k => /efectivo ven/.test(k)))
    : claves.filter(k => (k === x || (' ' + k + ' ').includes(' ' + x + ' ')) && !/efectivo ven/.test(k));
  const faltan = pedidos.filter(x => !suyas(x).length);
  const elegidas = pedidos.length ? [...new Set(pedidos.flatMap(suyas))] : ciudades.length ? ciudades : claves;
  const conNombre = pedidos.length > 0 || ciudades.length > 0;
  if (!unDia && !conNombre) return '¿De qué país? Para varios días dime uno. Ej.: *tasas de Colombia del ' + cortaHT(desde) + ' al ' + cortaHT(hasta) + '*. De un solo día te las paso todas.';

  const lineas = [];
  for (const k of elegidas){
    const todas = porPais[k], nombre = String(todas[todas.length - 1].pais).trim();
    const antes = todas.filter(f => f.dia < desde).pop();
    // solo los cambios de verdad: la foto del cierre repite la misma tasa
    const pasos = [];
    for (const f of todas.filter(x => x.dia >= desde)){
      const u = pasos.length ? pasos[pasos.length - 1] : antes;
      if (!u || texto(u, true) !== texto(f, true)) pasos.push(f);
    }
    const delDia = todas.filter(f => f.dia >= desde), ultima = delDia.length ? delDia[delDia.length - 1] : antes;
    if (!ultima || !texto(ultima, true)) continue;
    const cuando = f => (unDia ? '' : cortaHT(f.dia) + ' ') + f.hora_ec;
    // sin nada guardado ese dia: la ultima que habia, diciendo de cuando es
    const vieja = !delDia.length ? ' _(anotada el ' + cortaHT(antes.dia) + ')_' : '';
    if (!conNombre){
      const cambio = pasos.length > (antes ? 0 : 1) ? ' _(cambió ese día)_' : '';
      lineas.push({ nombre, t: texto(ultima) + corto(reciboHT(todas, ultima)) + vieja + cambio });
      continue;
    }
    const tramos = (antes ? [antes] : []).concat(pasos), t = [];
    if (tramos.length <= 1) t.push(texto(ultima, true) + vieja);
    else tramos.slice(-15).forEach((f, i, a) => t.push('\n  • ' + (f === antes ? 'hasta las ' + cuando(a[i + 1]) : 'desde las ' + cuando(f)) + ': ' + texto(f, true)));
    const ur = reciboHT(todas, ultima);
    if (recibir(ur)) t.push('\n  • ' + recibir(ur));
    lineas.push({ nombre, t: t.join('') });
  }
  // todas las ciudades de Venezuela en efectivo con la misma tasa: una sola linea
  const efectivo = lineas.filter(l => /efectivo ven/i.test(l.nombre));
  const juntas = efectivo.length > 1 && efectivo.every(l => l.t === efectivo[0].t);
  const L = lineas.filter(l => !juntas || !efectivo.includes(l) || l === efectivo[0]).map(l => '*' + (juntas && l === efectivo[0] ? 'Efectivo Venezuela' : l.nombre) + ':* ' + l.t);
  if (faltan.length) L.push('⚠️ De ' + faltan.map(x => x.charAt(0).toUpperCase() + x.slice(1)).join(' y ') + ' no tengo nada guardado de ' + (unDia ? 'ese día.' : 'esas fechas.'));
  if (!lineas.length) return faltan.length ? '📅 ' + cual.charAt(0).toUpperCase() + cual.slice(1) + '\n' + L.join('\n') : 'No tengo tasas guardadas de ' + (unDia ? 'ese día (' + cual + ').' : 'esas fechas (' + cual + ').');
  // Hasta que arranco la revision de la hoja solo se guardaba lo cambiado por Telegram.
  const revisado = filas.some(f => f && /^(?:revision_hoja|foto_cierre)$/.test(f.fuente) && f.dia <= desde);
  return '📅 *Tasas ' + (unDia ? 'del ' : '') + cual + '*' + (p.modo ? ' (' + p.modo.toUpperCase() + ')' : '') + '\n_Desde Ecuador, por 1$_' + (/ · recibo /.test(L.join()) ? '\n_Recibo' + (suelto ? ' (detal / mayor)' : '') + ': cuánto de allá es 1$_' : '') + '\n\n' + L.join('\n')
    + (revisado ? '' : '\n\n⚠️ De esa fecha solo tengo lo que se cambió por Telegram. Si alguien cambió la hoja a mano, ese cambio no quedó guardado.');
}
