// ===== LA FRASE OBLIGATORIA EN EL VOUCHER (detal, cuentas de Ecuador; 29/12, Kelvin) =====
// Vive SOLO aqui. La copian build_media (que dice la foto), build_ia_atencion (frena o avisa), build_vigilar_monto (aviso a los 15 min),
// build_operacion_publicar y build_liberar_noche (la nota de la foto en el grupo): si cambia, se despliegan los cinco.
//   papel de deposito en efectivo sin la frase -> se FRENA hasta que mande la foto con la frase escrita
//   transferencia por la app sin la frase      -> pasa, y se le deja un aviso (mas fuerte si reincide)
//   papel que no se lee bien                   -> pasa, con una nota en el grupo para que la revisen
const FRASE_JK = 'Contactanos al 0961230380';
const PIDE_FRASE_JK = '👉 *' + FRASE_JK + '*';

const llanoFraseJK = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
// "Contactanos" o "Contactame", con tilde o sin ella, o el numero solo (a mano se lee mal alguna letra o algun digito).
function traeFraseJK(t){
  const x = llanoFraseJK(t);
  return /\bcont[a-z]{2,6}(nos|me)\b/.test(x) || /9612303|61230380/.test(x.replace(/[^0-9]/g, ''));
}
// De lo que leyo la IA en la foto a una marca corta, sin numeros (el resto del bot busca montos y referencias en ese texto).
function marcaVoucherJK(o){
  o = o || {};
  const papel = llanoFraseJK(o.papel).trim();
  if (papel !== 'si' && papel !== 'no') return '';
  const motivo = llanoFraseJK(o.motivo).trim(), escrito = String(o.escrito || '');
  const frase = traeFraseJK(o.motivo) || traeFraseJK(escrito) ? 'si'
    : papel === 'si' ? (llanoFraseJK(o.legible).trim() === 'si' ? 'no' : 'dudosa')
    : (!motivo || /no (aparece|visible|se ve)/.test(motivo)) ? 'no se ve' : 'no';
  return ', Voucher: ' + (papel === 'si' ? 'papel' : 'app') + ', Frase: ' + frase;
}
// Las capturas de antes del 29/12 no traen la marca: null (no se frenan ni se avisan).
function voucherDeJK(texto){
  const m = String(texto || '').match(/, Voucher: (papel|app), Frase: (si|no se ve|no|dudosa)/);
  return m ? { papel: m[1] === 'papel', frase: m[2] } : null;
}
// Solo bancos de Ecuador en dolares: ahi es donde se pide la frase.
const BANCO_EC_JK = /pichincha|guayaquil|produbanco|pacifico|bolivariano|austro|machala|\bloja\b|banco internacional|solidario|ruminahui|amazonas|coopnacional|banco del barrio|mi vecino|tu banco|servipagos|western|facilito|\bdeuna\b|\bjep\b|\bcoop|mutualista|banecuador/;
const esEcuadorJK = (banco, moneda) => (!moneda || moneda === 'USD') && BANCO_EC_JK.test(llanoFraseJK(banco));

// El MISMO papel fotografiado otra vez, aunque la IA leyera distinto algun numero de la referencia.
function mismoPapelJK(a, b){
  if (typeof a.monto === 'number' && typeof b.monto === 'number' && Math.abs(a.monto - b.monto) >= 0.01) return false;
  const x = String(a.ref || ''), y = String(b.ref || '');
  if (!x || !y || x === y || x.endsWith(y) || y.endsWith(x)) return true;
  if (Math.abs(x.length - y.length) > 2) return false;
  let fila = Array.from({ length: y.length + 1 }, (_, i) => i);
  for (let i = 1; i <= x.length; i++){
    const otra = [i];
    for (let j = 1; j <= y.length; j++) otra[j] = Math.min(otra[j - 1] + 1, fila[j] + 1, fila[j - 1] + (x[i - 1] === y[j - 1] ? 0 : 1));
    fila = otra;
  }
  return fila[y.length] <= 2;
}

const NOTA_GRUPO_FRASE_JK = '⚠️ Revisar la frase del voucher';
// c = una captura guardada con el pedido ({ texto, banco, moneda })
const notaGrupoJK = c => { const v = voucherDeJK(c.texto); return !!v && v.papel && v.frase === 'dudosa' && esEcuadorJK(c.banco, c.moneda); };
const AVISO_FRASE_JK = '📌 Para la próxima es *obligatorio* colocar en el concepto de tu transferencia, así tal cual:\n' + PIDE_FRASE_JK;
const AVISO_FRASE_REINCIDE_JK = '⚠️ Ya te lo habíamos pedido: tu transferencia no trae la frase en el concepto. Si no la colocas, *corres el riesgo de perder tu dinero*.\n'
  + 'Colócala siempre, así tal cual:\n' + PIDE_FRASE_JK;
