// ===== ALARMA DE SALDO DE OPENAI: CUANTO QUEDA Y SI HAY QUE AVISAR =====
// OpenAI no deja consultar el saldo que queda, solo lo GASTADO. Por eso: lo que queda = el saldo que Kelvin anota en el
// formulario (lo que sale en la pagina de pagos) menos lo que se ha gastado desde ese momento.
// Aparte, "Probar OpenAI" hace una llamada minima: si OpenAI contesta que no hay creditos, se avisa aunque la cuenta diga otra cosa.
const LIMITE = 1;                    // avisar cuando quede esto o menos (USD)
const HORA = 3600000;
const REPETIR = { bajo: 2 * HORA, agotado: HORA, anotar: 6 * HORA, falla: 24 * HORA };   // cada cuanto se repite, hasta que recargue
const LINK_PAGO = 'https://platform.openai.com/settings/organization/billing/';

// Lo gastado (USD) segun la respuesta de OpenAI, o null si no se pudo leer.
function gastoDe(r){
  if (!r || r.statusCode !== 200 || !r.body || !Array.isArray(r.body.data)) return null;
  let total = 0;
  for (const dia of r.body.data) for (const x of (dia.results || [])){
    const v = Number(x && x.amount && x.amount.value);
    if (isFinite(v)) total += v;
  }
  return total;
}
function sinCreditos(r){
  if (!r || r.statusCode === 200) return false;
  let t = '';
  try { t = JSON.stringify(r); } catch(e){ t = ''; }
  return /insufficient_quota|credit_balance_exhausted|no credits remaining|exceeded your current quota/i.test(t);
}

// estado: { saldo, desde, gastoBase, nuevo, tipo, ultimo, fallas }. Devuelve { estado, texto }; texto vacio = no se avisa.
function decidir(estadoAntes, respGasto, respPrueba, ahora, linkForm){
  const e = Object.assign({ fallas: 0 }, estadoAntes || {});
  const dolares = n => '$' + Math.max(0, n).toFixed(2);
  const comoSeguir = '\n\n1. Recarga aquí: ' + LINK_PAGO + '\n2. Anota el saldo nuevo aquí: ' + linkForm;
  const anotado = typeof e.saldo === 'number';
  const gasto = gastoDe(respGasto);
  e.fallas = gasto === null ? (e.fallas || 0) + 1 : 0;
  if (anotado && gasto !== null && typeof e.gastoBase !== 'number') e.gastoBase = gasto;    // primera lectura despues de anotar
  const queda = anotado && gasto !== null ? e.saldo - (gasto - e.gastoBase) : null;
  if (queda !== null) e.queda = Math.round(queda * 100) / 100;

  let tipo = '', texto = '';
  if (sinCreditos(respPrueba)){
    tipo = 'agotado';
    texto = '🚨🚨🚨 ALARMA: SE ACABÓ EL SALDO DE OPENAI\n\nEl bot NO les está contestando a los clientes.' + comoSeguir;
  } else if (queda !== null && queda <= 0){
    tipo = 'anotar';
    texto = '⚠️ Según mi cuenta el saldo de OpenAI ya se acabó, pero OpenAI todavía responde. Mira cuánto queda aquí: ' + LINK_PAGO
      + '\nY anótalo aquí para poder avisarte: ' + linkForm;
  } else if (queda !== null && queda <= LIMITE){
    tipo = 'bajo';
    texto = '🚨🚨🚨 ALARMA: QUEDA POCO SALDO DE OPENAI\n\nQuedan más o menos ' + dolares(queda) + '. Si se acaba, el bot deja de contestarles a los clientes.' + comoSeguir;
  } else if (!anotado){
    tipo = 'anotar';
    texto = '⚠️ Para avisarte del saldo de OpenAI me falta saber cuánto hay. Míralo aquí: ' + LINK_PAGO + '\nY anótalo aquí: ' + linkForm;
  } else if (e.fallas >= 3){          // una o dos fallas seguidas pueden ser de internet
    tipo = 'falla';
    texto = '⚠️ No pude leer lo gastado en OpenAI, así que ahora no puedo avisarte cuando quede ' + dolares(LIMITE)
      + '. Revisa en n8n el nodo "Leer Gasto" de "Alarma de saldo de OpenAI" (respuesta ' + String((respGasto && respGasto.statusCode) || 'sin conexión') + ').';
  }

  // Acaba de anotar un saldo: siempre se le confirma, salvo que ya toque una alarma.
  if (e.nuevo && !tipo){
    if (gasto !== null) texto = '✅ Anotado: quedan ' + dolares(queda) + ' en OpenAI. Te aviso cuando quede ' + dolares(LIMITE) + '.';
    else texto = '⚠️ Anoté el saldo, pero no pude leer lo gastado en OpenAI. Lo intento otra vez en 30 minutos.';
    delete e.nuevo; e.tipo = ''; e.ultimo = 0;
    return { estado: e, texto };
  }
  const recienAnotado = !!e.nuevo;
  delete e.nuevo;
  if (!tipo){ e.tipo = ''; e.ultimo = 0; return { estado: e, texto: '' }; }

  // La primera vez suena a cualquier hora; las repeticiones, solo de 7 am a 10 pm (hora de Ecuador).
  const horaEc = new Date(ahora - 5 * HORA).getUTCHours();
  const toca = recienAnotado || e.tipo !== tipo || (ahora - (e.ultimo || 0) >= REPETIR[tipo] - 60000 && horaEc >= 7 && horaEc < 22);
  if (!toca) return { estado: e, texto: '' };
  e.tipo = tipo; e.ultimo = ahora;
  return { estado: e, texto };
}
