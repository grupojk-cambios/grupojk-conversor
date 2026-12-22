// ===== PREGUNTAS LIBRES SOBRE CAMBIOS JK (21/12, Kelvin: "que me responda todo lo referente a mi empresa") =====
// Solo cuando no era un pedido de cuenta, tasa o cotizacion. El HORARIO se contesta aqui mismo, sin IA, con horario_jk.js;
// lo demas sigue a Supabase (solo LECTURA) y a la IA.
const MESES_P = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const DIAS_P = ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado'];
const DIA_MS = 86400000;
const isoP = ms => new Date(ms).toISOString().slice(0, 10);
const hoyEc = ms => isoP(ms - 5 * 3600000);
const masDias = (iso, n) => isoP(Date.parse(iso + 'T00:00:00Z') + n * DIA_MS);
// Palabras de la pregunta, sin tildes: "20 de diciembre" y "20/12" quedan legibles
const palabrasP = t => ' ' + sinTildesP(t).replace(/[^a-z0-9/\s]+/g, ' ').replace(/\s+/g, ' ').trim() + ' ';

// Fechas exactas que nombra ("20 de diciembre", "20/12", "el 24"). futuro = se busca la proxima (horario); si no, la ultima que paso.
function fechasNombradas(t, hoy, futuro){
  const out = [];
  const poner = (d, m, a) => {
    let anio = a ? (a < 100 ? 2000 + a : a) : Number(hoy.slice(0, 4));
    const arma = x => x + '-' + String(m).padStart(2, '0') + '-' + String(d).padStart(2, '0');
    let f = arma(anio);
    if (!a && futuro && f < hoy) f = arma(anio + 1);
    if (!a && !futuro && f > hoy) f = arma(anio - 1);
    const ok = new Date(f + 'T00:00:00Z');
    if (!isNaN(ok) && ok.getUTCDate() === d) out.push(f);
  };
  let s = t.replace(/\b(\d{1,2})\s+de\s+([a-z]+)(?:\s+(?:de|del)\s+(\d{4}))?\b/g, (x, d, m, a) => {
    const i = MESES_P.indexOf(m === 'setiembre' ? 'septiembre' : m);
    if (i === -1) return x;
    poner(Number(d), i + 1, a ? Number(a) : 0); return ' ';
  });
  s = s.replace(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/g, (x, d, m, a) => {
    if (Number(m) < 1 || Number(m) > 12) return x;
    poner(Number(d), Number(m), a ? Number(a) : 0); return ' ';
  });
  s.replace(/\b(?:el|dia|del)\s+(\d{1,2})\b(?!\s*(?:%|usd|dolares|mil|\/))/g, (x, d) => {
    d = Number(d); if (d < 1 || d > 31) return x;
    let a = Number(hoy.slice(0, 4)), m = Number(hoy.slice(5, 7)); const dh = Number(hoy.slice(8, 10));
    if (futuro && d < dh) m++; else if (!futuro && d > dh) m--;
    if (m > 12){ m = 1; a++; } if (m < 1){ m = 12; a--; }
    poner(d, m, a); return x;
  });
  return out;
}

// De que dias pregunta. Sin decir nada: hoy. Varias fechas ("hoy y ayer") = del primero al ultimo.
function rangoPregunta(texto, ahora){
  let t = palabrasP(texto);
  const hoy = hoyEc(ahora), dow = new Date(hoy + 'T00:00:00Z').getUTCDay();
  const lunes = masDias(hoy, -((dow + 6) % 7)), mes1 = hoy.slice(0, 8) + '01';
  const r = [];
  const si = (re, d, h) => { if (re.test(t)){ r.push([d, h]); t = t.replace(re, ' '); } };
  si(/\b(?:antier|anteayer|antes de ayer)\b/, masDias(hoy, -2), masDias(hoy, -2));
  si(/\bayer\b/, masDias(hoy, -1), masDias(hoy, -1));
  si(/\bhoy\b/, hoy, hoy);
  si(/\b(?:semana pasada|la pasada semana|semana anterior)\b/, masDias(lunes, -7), masDias(lunes, -1));
  si(/\b(?:esta semana|de la semana|en la semana|semanal|semana)\b/, lunes, hoy);
  const finMesP = masDias(mes1, -1);
  si(/\b(?:mes pasado|mes anterior)\b/, finMesP.slice(0, 8) + '01', finMesP);
  si(/\b(?:este mes|del mes|en el mes|mensual|mes)\b/, mes1, hoy);
  const u = t.match(/\bultimos?\s+(\d{1,2})\s+dias\b/);
  if (u) r.push([masDias(hoy, 1 - Math.max(1, Number(u[1]))), hoy]);
  const exactas = fechasNombradas(t, hoy, false);
  exactas.forEach(f => r.push([f, f]));
  if (!exactas.length) MESES_P.forEach((m, i) => {
    if (!new RegExp('\\b' + m + '\\b').test(t)) return;
    let a = Number(hoy.slice(0, 4)); if (i + 1 > Number(hoy.slice(5, 7))) a--;
    const d = a + '-' + String(i + 1).padStart(2, '0') + '-01';
    const h = isoP(Date.UTC(a, i + 1, 0));
    r.push([d, h > hoy ? hoy : h]);
  });
  DIAS_P.forEach((d, i) => { if (new RegExp('\\b' + d + '\\b').test(t)) { const f = masDias(hoy, -((dow - i + 7) % 7)); r.push([f, f]); } });
  if (!r.length) return { desde: hoy, hasta: hoy, dicho: false, recortado: false };
  let desde = r.map(x => x[0]).sort()[0];
  const hasta = r.map(x => x[1]).sort().pop();
  const tope = masDias(hasta, -61), recortado = desde < tope;      // maximo 2 meses por pregunta
  if (recortado) desde = tope;
  return { desde, hasta, dicho: true, recortado };
}

// ----- HORARIO: respuesta fija -----
const rangoTxtP = r => 'de ' + horaJK(r[0]) + ' a ' + horaJK(r[1]);
const diaDe = iso => new Date(iso + 'T00:00:00Z');
function pideHorario(texto){
  const t = palabrasP(texto);
  if (/\bhorarios?\b/.test(t)) return true;
  // "cuanto cerramos", "el cierre de caja", "abre el reporte" no son el horario
  if (/\b(?:cuant[oa]s?|caja|cajas|ganancias?|reportes?|corte|cortes|cuentas?|dolares|usd)\b/.test(t)) return false;
  return /\b(?:abren|abrimos|abre|abriran|cierran|cerramos|cierra|cerraran|laboran|laboramos|labora|trabajamos|trabajan|se trabaja|atienden|atendemos|abiertos?|cerrados?)\b/.test(t)
    && /\b(?:hora|hoy|manana|dia|dias|lunes|martes|miercoles|jueves|viernes|sabados?|domingos?|feriados?|navidad|nochebuena|ano|enero|diciembre|el \d{1,2}|\d{1,2}\/\d{1,2})\b/.test(t);
}
function respuestaHorario(texto, ahora){
  const t = palabrasP(texto), hoy = hoyEc(ahora);
  const pedidas = fechasNombradas(t, hoy, true);
  const anio = x => { const f = hoy.slice(0, 4) + x; return f < hoy ? (Number(hoy.slice(0, 4)) + 1) + x : f; };
  if (/\bnavidad\b/.test(t)) pedidas.push(anio('-12-25'));
  if (/\bnochebuena\b/.test(t)) pedidas.push(anio('-12-24'));
  if (/\bfin de ano\b/.test(t)) pedidas.push(anio('-12-31'));
  if (/\b(?:ano nuevo|primero de enero)\b/.test(t)) pedidas.push(anio('-01-01'));
  if (/\bpasado manana\b/.test(t)) pedidas.push(masDias(hoy, 2));
  else if (/\bmanana\b/.test(t) && !/\b(?:la|de la) manana\b/.test(t)) pedidas.push(masDias(hoy, 1));
  const dow = diaDe(hoy).getUTCDay();
  if (!pedidas.length) DIAS_P.forEach((d, i) => { if (new RegExp('\\b' + d + '\\b').test(t)) pedidas.push(masDias(hoy, (i - dow + 7) % 7)); });
  const linea = f => { const r = diaJK(diaDe(f)).rango; return (f === hoy ? 'hoy ' : '') + fechaJK(diaDe(f)) + ': ' + (r ? rangoTxtP(r) : 'CERRADO, no se labora'); };
  const L = [];
  for (const f of [...new Set(pedidas)].filter(f => f !== hoy).sort()) L.push('📅 *' + linea(f) + '*');
  const h = horarioDe(ahora);
  L.push('🕘 ' + linea(hoy).replace(/^h/, 'H') + ' (ahora estamos ' + (h.abierto ? 'ABIERTOS' : 'CERRADOS, abrimos ' + h.cuandoAbre) + ')');
  // El eventual que este corriendo, o el que pidan por su nombre ("horario navideño" en noviembre)
  const ev = diaJK(diaDe(hoy)).ev
    || HORARIOS_EVENTUALES.find(e => e.activo && e.hasta >= hoy && sinTildesP(e.nombre).split(' ').some(p => p !== 'horario' && p.length > 3 && t.indexOf(' ' + p) !== -1)) || null;
  const normal = x => '• Lunes a sábado: ' + rangoTxtP(x.semana) + '\n• Domingos: ' + rangoTxtP(x.domingo);
  if (ev){
    L.push('', '*' + ev.nombre + '* (del ' + fechaJK(diaDe(ev.desde)) + ' al ' + fechaJK(diaDe(ev.hasta)) + ')', normal(ev));
    for (const f of Object.keys(ev.fechas || {}).filter(x => x >= hoy).sort()) L.push('• ' + fechaJK(diaDe(f)) + ': ' + (ev.fechas[f] ? rangoTxtP(ev.fechas[f]) : 'CERRADO'));
    L.push('', '*Horario habitual* (vuelve el ' + fechaJK(diaDe(masDias(ev.hasta, 1))) + ')', normal(HORARIO_JK));
  } else L.push('', '*Horario habitual*', normal(HORARIO_JK));
  L.push('', '_Hora de Ecuador. Es el mismo para detal y mayor._');
  return L.join('\n');
}
// Una pregunta del negocio que NO es cuenta ni tasa, aunque nombre un pais ("cuanto debe Colombia", "cuanto hay en la cuenta de Ecuador").
const esDelNegocio = texto => {
  const t = palabrasP(texto);
  return /\b(?:ganancias?|ganamos|ganado|utilidad|perdidas?|perdimos|gastos?|gastamos|nominas?|sueldos?|salarios?|saldos?|deudas?|deudor(?:es)?|deben?|debemos|fiados?|cierres?|cobrador(?:es)?|ventas?|vendimos|operaciones|pedidos?|reportes?|resumen|contabilidad|proveedor(?:es)?|prestamos?|empleados?|abonos?|historial)\b/.test(t)
    || /\bcuant[oa]s? (?:plata |dinero |saldo |real(?:es)? )?(?:hay|tenemos|queda|quedan|quedo) en\b/.test(t) || /\bcuant[oa]s (?:clientes|rst|envios|transacciones)\b/.test(t);
};
// Palabras pegadas al escribir rapido: "damenombre de quien" -> "dame nombre de quien"
const despegar = s => String(s || '').replace(/\b(dame|dime|pasame|p[aá]same|mandame|m[aá]ndame)(?=(?:el|la|los|las|nombres?|cual(?:es)?|quien(?:es)?|cuant[oa]s?|de)\b)/gi, '$1 ');
// De quien preguntan: lo que queda al quitar las palabras comunes ("cuanto debe Juan Perez" -> juan, perez).
const COMUNES_P = new Set(('a al algo algun alguna algunos ahi ahora aqui antes anoche ano anos asi aun bien bot bueno busca buscame cada casi como con contra cual cuales cuando cuanta cuantas cuanto cuantos '
  + 'dame dar de del desde dia dias dice dicen dime decime dinero donde dos el ella ellos en entre era es esa ese eso esos esta estaba estamos estan estar estas este esto estos explica explicame favor fue fueron gracias ha habia han hasta hay haya hace hacen hacer hacemos hecho hizo hola hora horas horario '
  + 'ir jk cambios empresa grupo la las le les lista lleva llevamos llevo lo los llega llego llegaron luego mal manda mandame mandaron mando mas me mejor menos mes mi mio mira mis monto mostrar muestra muestrame mucho muy nada necesito ni no nombre nombres nos nuestro nuestra nuevo nuevos nunca o oye otra otro para pagado pagan pagar pagaron pago pagos paga pasa pasado pasada pasame paso peor pero plata poco por porque porfa porfavor primero primera puede pueden puedes punto '
  + 'que queda quedan quedo quien quienes quiero real revisa revisame saber sabes se sea segun semana ser si sigue sin sino sobre solo somos son su sus tal tambien tanto te tenemos tengo tenia tiene tienen toca toda todas todavia todo todos total tu tus ultima ultimas ultimo ultimos un una uno unos va vamos van ve ver vez y ya yo estado funciona funcionan sirve significa diferencia regla reglas requisito requisitos pasos proceso codigo codigos digitos dura duran vence vencen vigencia minutos '
  + 'atrasado atrasados vencido vencidos anteriores sistema contable consulta consultas consultar consultaste informacion info datos dato saca sacas sacaste sacan busca buscas leer lee lees responde respondes respondiste contesta contestas grupos aviso avisos '
  + 'hubo hubieron vendio vendieron vende cuesta cuestan vale necesita necesitan sirven puedo podemos debia debian deberia recibimos recibieron recibio hicimos hicieron salio salieron sale salen entro entraron entra abrir abren abrio cerrado cerrados alguien ninguno ninguna persona personas plazo limite tope permitido maximo minimo tiempo exactamente ambos par comparado comparar compara suma sumar dado dados cada fecha fechas numero cantidad lugar parte forma manera manda llama llaman pendiente seguro cierto verdad caso general '
  + 'lunes martes miercoles jueves viernes sabado domingo hoy ayer antier anteayer manana enero febrero marzo abril mayo junio julio agosto septiembre setiembre octubre noviembre diciembre semanal mensual pasados anterior '
  + 'abono abonos abonado abonaron adelanto adelantos app balance banco bancos caja cajas capital cierre cierres cerro cerramos cliente clientes clienta cobrado cobrados cobrador cobradores cobramos cobrar cobraron cobro contabilidad comision comisiones completa completo corte cortes cuadra cuadro cuenta cuentas debe debemos deben debo depositaron deposito depositos detal detalle detalles deuda deudas deudor deudores dolar dolares efectivo egresos empleado empleados entrega entregado entregar entregas entregaron entrego enviada enviadas enviado enviados envio envios equipo facturado falta faltan fiado fiados fijos ganado ganamos ganancia ganancias gano ganar gasta gastado gastamos gastaron gasto gastos ingreso ingresos inversion mayor mayoristas minorista moneda monedas movimientos neta neto nomina nominas operacion operaciones operadora operadoras pendiente pendientes pedido pedidos pidieron pidio perdida perdidas perdimos prestamo prestamos producido promedio proveedor proveedores rct reporte reportes resumen resultado retiro retiros rst salario salarios saldo saldos servicios sueldo sueldos tarjeta tarjetas tasa tasas transaccion transacciones usd usdt utilidad vendido vendieron vendimos venta ventas zelle binance bs cop '
  + 'ecuador peru colombia venezuela argentina uruguay chile paraguay brasil bolivia panama nicaragua honduras guatemala cuba mexico europa euros pichincha pacifico guayaquil produbanco bolivariano solidario austro internacional jep banesco mercantil').split(' '));
function nombresPregunta(texto){
  texto = despegar(texto);
  const w = [...new Set(palabrasP(texto).replace(/[/]/g, ' ').trim().split(' '))].filter(x => x.length >= 3 && !/\d/.test(x) && !COMUNES_P.has(x));
  if (!w.length) return [];
  if (w.length <= 3) return w;
  // Una frase larga: solo lo que escribieron con mayuscula en medio de la frase
  const may = (String(texto).match(/(?!^)(?<=[a-záéíóúñ,]\s+)[A-ZÁÉÍÓÚÑ][A-Za-zÁÉÍÓÚÑáéíóúñ]{2,}/g) || []).map(sinTildesP);
  return w.filter(x => may.indexOf(x) !== -1).slice(0, 3);
}
// QUE LEER: si TODA la pregunta es de temas conocidos, solo esas consultas (cada una tarda medio segundo). Con una sola palabra que
// no este aqui, null = se lee todo: mejor lento que incompleto.
const contaP = (...k) => ['mayor', 'detal'].flatMap(m => k.map(x => m + '_' + x));
const RETIROS_P = ['rst', 'rstpend', 'cobradores', 'cortes', 'entregas'];
const GANANCIA_P = contaP('reportes', 'cierres', 'ventas', 'cripto', 'movimientos', 'cuentas');
const TEMAS_P = [
  [/^(?:rst|rsts|retiros?|cobrador(?:es)?|cortes?|entregas?|entregaron)$/, RETIROS_P],
  [/^(?:ganancias?|ganamos|ganado|utilidad|cierres?)$/, GANANCIA_P],
  [/^(?:gastos?|gastamos|gastado|nominas?|sueldos?)$/, GANANCIA_P.concat(contaP('servicios', 'nomina', 'fijos', 'empleados'))],
];
const SUELTAS_P = new Set(('a al y o e ni de del el la los las en por para que cual cuales cuanto cuanta cuantos cuantas es son fue fueron era hay hubo hubieron hoy ayer antier anteayer dia dias semana mes pasado pasada este esta '
  + 'ultimo ultimos ultima neta neto total mayor detal dame dime pasame me un una favor porfa bot jk cambios nos se tenemos tuvimos hicimos fue '
  + 'falta faltan todos todas atrasado atrasados vencido vencidos anteriores cobrar cobrado cobrados cobraron cobro pendiente pendientes quedan queda efectivo ' + MESES_P.join(' ') + ' ' + DIAS_P.join(' ')).split(' '));
const DEUDA_P = ['grupos', 'saldos'].concat(contaP('deudores', 'proveedores'));
// Lo que sigue a otra pregunta ("¿cuales?", "¿de quien?") lee lo del tema citado; sin cita, lo de todas las preguntas recientes.
const temasDe = texto => { const c = new Set(); for (const w of palabrasP(texto).trim().split(' ')){ const x = TEMAS_P.find(y => y[0].test(w)); if (x) x[1].forEach(k => c.add(k)); } return c; };
function clavesSigue(citado, charla){
  const c = citado ? temasDe(citado) : new Set();
  if (!citado && charla.length && charla.every(x => x.claves)) charla.forEach(x => x.claves.forEach(k => c.add(k)));
  return c.size ? [...c] : null;
}
const SIGUE_P = new Set('y pero ok bot dame dime pasame el la los las nombre nombres de a en con que son es cual cuales quien quienes cuanto cuanta cuantos cuantas cliente clientes banco monto hora eso esos ese donde cuando por'.split(' '));
const sigueJK = texto => palabrasP(despegar(texto)).trim().split(' ').every(w => SIGUE_P.has(w));
function clavesPregunta(texto, nombres, citado){
  if (citado) return null;
  if (nombres && nombres.length){
    // "cuanto debe Juan Perez": solo saldos y deudas. Con cualquier otra palabra se lee todo lo de esa persona.
    const resto = palabrasP(texto).trim().split(' ').filter(w => nombres.indexOf(w) === -1), deuda = /^(?:debe|deben|deuda|deudas|saldo)$/;
    return resto.some(w => deuda.test(w)) && resto.every(w => deuda.test(w) || SUELTAS_P.has(w)) ? DEUDA_P : null;
  }
  const claves = new Set();
  for (const w of palabrasP(texto).trim().split(' ')){
    const tema = TEMAS_P.find(x => x[0].test(w));
    if (tema) tema[1].forEach(k => claves.add(k));
    else if (!SUELTAS_P.has(w) && !/^[\d/]+$/.test(w)) return null;
  }
  return claves.size ? [...claves] : null;
}
