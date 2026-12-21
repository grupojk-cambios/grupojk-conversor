// ===== ¿TOCA AVISAR LA APERTURA O EL CIERRE? =====
// El reloj corre cada media hora (minutos 1 y 31). Aqui se mira el horario de HOY (habitual o eventual): si acabamos de
// abrir sale la apertura, si acabamos de cerrar sale el cierre, y si no, nada. Un dia cerrado no avisa nada.
const grupos = [
  '593961230380-1588719606@g.us',
  '120363291497664389@g.us',
  '593961230380-1588719963@g.us'
];
const ahora = Date.now();
const hor = horarioDe(ahora);
const ecAhora = new Date(ahora - 5 * 3600000);
const horas = ecAhora.getUTCHours() + ecAhora.getUTCMinutes() / 60;
const recien = h => horas >= h && horas < h + 0.5;
let tipo = '';
if (hor.rango && recien(hor.rango[0])) tipo = 'apertura';
else if (hor.rango && recien(hor.rango[1])) tipo = 'cierre';
// A mano en n8n ("Execute workflow") sale siempre, como antes: en la mañana la apertura y en la tarde el cierre.
try { if (!tipo && $execution.mode === 'test') tipo = horas < 12 ? 'apertura' : 'cierre'; } catch(e){}

if (!tipo) return [];
if (tipo === 'apertura') {
  return [{ json: {
    tipo: 'apertura',
    grupos: grupos,
    stickerUrl: 'https://grupojk-cambios.github.io/grupojk-conversor/logos/sticker-apertura.webp'
  } }];
}
const saludo = horas >= 19 ? '¡Buenas noches!' : '¡Buenas tardes!';
return [{ json: {
  tipo: 'cierre',
  grupos: grupos,
  imageUrl: 'https://raw.githubusercontent.com/grupojk-cambios/grupojk-conversor/main/public/logos/imagen-cierre.jpg',
  // La imagen dice "quedara para MAÑANA": si mañana no se labora, el texto aclara cuando volvemos.
  texto: saludo + (hor.diasParaAbrir > 1 ? ' Volvemos ' + hor.cuandoAbre + '. Los depósitos que lleguen desde ahora se procesan ese día.' : ' Hasta mañana')
} }];
