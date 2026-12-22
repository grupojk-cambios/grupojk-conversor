// ===== ¿ES UNA PREGUNTA SOBRE CAMBIOS JK? (grupo de avisos, 21/12) =====
// UNICO sitio: avisos_es_pregunta.js. Lo copian al construirse el bot principal (para dejar pasar el mensaje) y "Avisos: pasar
// cuentas y tasas" (para contestarlo). Una charla o un comentario ("ya le pague al cliente") NO es una pregunta: silencio.
const sinTildesP = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const TEMA_JK = '(?:horarios?|ganancias?|ganamos|utilidad(?:es)?|perdidas?|gastos?|gastamos|ingresos?|nominas?|sueldos?|salarios?|adelantos?|saldos?|deudas?|deudor(?:es)?|fiados?|cajas?|cierres?|cobrador(?:es)?|cortes?|entregas?|ventas?|vendimos|operaciones|pedidos|reportes?|resumen|balance|contabilidad|proveedor(?:es)?|prestamos?|empleados|clientes|bancos|capital|efectivo en caja|pendientes|abonos)';
// Pregunta de una o dos palabras, sin signos: "cuales", "de quien", "y cuanto". Sola puede ser charla; CITANDO un mensaje es una pregunta.
const esPreguntaCorta = texto => /^(?:y )?(?:de |a |en |con )?(?:cual(?:es)?|quien(?:es)?|cuant[oa]s?|cuando|donde|por ?que|que cliente|que banco)$/.test(sinTildesP(texto).replace(/[^a-z\s]+/g, ' ').replace(/\s+/g, ' ').trim());
function esPreguntaJK(texto, citando){
  const crudo = String(texto || '').trim();
  if (!crudo || crudo.length > 600) return false;
  let t = sinTildesP(crudo).replace(/[^a-z0-9?$\s]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (citando && esPreguntaCorta(crudo)) return true;
  // el saludo o el "bot" del comienzo no cuentan: "hola bot, cuanto vendimos ayer"
  t = t.replace(/^(?:(?:hola|buenas|buenos|buen|dias?|tardes?|noches?|oye|ey|epa|mira|bot|jk|por favor|porfa)\s+)+/, '');
  if (/[?¿]/.test(crudo) && /[a-z]{2}/.test(t)) return true;
  if (/^y\s+(?:el|la|los|las|de|del|en|ayer|antier|anteayer|hoy|manana|esta|este|cuant[oa]s?|que|quien)\b/.test(t) && t.split(' ').length <= 8) return true;
  if (/^(?:que|cual(?:es)?|cuant[oa]s?|como|cuando|donde|quien(?:es)?|por que|a que hora|a como|en que|de que|hasta que|desde que|con que|para que|dime|dame|decime|muestra(?:me)?|explica(?:me)?|ensena(?:me)?|pasa(?:me)?|manda(?:me)?|envia(?:me)?|busca(?:me)?|revisa(?:me)?|necesito|quiero|quisiera|hay)\b/.test(t)
      && t.split(' ').length >= 2) return true;
  // "RST atrasados", "retiros de ayer", "rst del viernes" (con cifras no: "RST 100$ Pichincha" es un retiro, no una pregunta)
  if (/^(?:los\s+)?(?:rst|retiros)\s+(?:atrasados|vencidos|pendientes|cobrados|por cobrar|del?\s+(?:hoy|ayer|antier|lunes|martes|miercoles|jueves|viernes|sabado|domingo|la semana))$/.test(t)) return true;
  // el tema solo, corto: "horario navideño", "ganancia de ayer", "deudores del mayor"
  return t.split(' ').length <= 7 && new RegExp('^(?:(?:el|la|los|las|mi|mis)\\s+)?' + TEMA_JK + '\\b').test(t);
}
