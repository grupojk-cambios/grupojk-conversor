// Prueba dedicada a las 2 listas (1ra ENVIO, 2da RECIBIR) y los 7 proveedores fijos
// sin depender de memoria Redis previa.
import { readFileSync } from 'fs';

const wf = JSON.parse(readFileSync('workflow_tasas_proveedores.json', 'utf8').replace(/^\uFEFF/, ''));
const findNode = (n) => wf.nodes.find(x => x.name === n);
const codIM = findNode('Interpretar Mensaje').parameters.jsCode;

const CSV = 'https://docs.google.com/spreadsheets/d/e/2PACX-1vRwirpun5iWeuc7fc0mvv-nXQl-2ZyJMkOOJbNGLoh9U5qb5Hy9SRKnldeifWHp8a10MC1UK_0DU8co/pub?output=csv';
const csv = await (await fetch(CSV + '&n=' + Date.now())).text();
const msgs = JSON.parse(readFileSync('pruebas/mensajes_proveedores.json', 'utf8'));
const txt = clave => msgs.find(x => x.clave === clave).texto;

function interpretar(textoMsg) {
  const $ = (n) => {
    const uno = (j) => ({ first: () => ({ json: j }), all: () => [{ json: j }] });
    if (n === 'Telegram Trigger') return uno({ message: { text: textoMsg, chat: { id: 627887509 } } });
    if (n === 'Redis Leer Pendiente') return uno({ pendienteRaw: '' });
    if (n === 'Redis Leer Proveedores') return uno({ provFormatos: '[]' }); // Redis VACIO
    if (n === 'Leer Paises') return uno({ data: csv });
    if (n === 'Combinar Mensajes') return uno({ textoFinal: textoMsg, mensajes: [textoMsg] });
    return uno({});
  };
  return new Function('$', codIM)($);
}

let fallos = 0;
const chk = (ok, et, det = '') => {
  if (!ok) fallos++;
  console.log(`  ${ok ? 'OK   ' : 'FALLO'} ${et.padEnd(50)} ${det}`);
};

console.log('=== 1) Reconocimiento fijo de los 7 proveedores (con Redis VACIO) ===');
const msgCambiosRene = `15/12/2026 🌷
Feliz Navidad y Prosperidad 🎄
*Tasa fluctuando por variacion en las tasas. Se estara actualizando*⬆️

  Para Recibir .      
  * A Bs 🪙: 47.700 actualizada
         * A USDT 💰 21.30 variando se harán ajustes de ser necesario.
         
    🇲🇽 Para Enviar a Mexico 

    * Retiros sin Tarjeta 🏦: *18.75
  Banco Disponibles: BBVA, Santander; Bancopel, Banorte 🪪
Agencias: Oxxo (Cobra 12 pesos de comisión por código) 
           

*Tasas sujetas a cambio*
  Transferencias: *18.75 Cualquier Banco`;

const pruebasProv = [
  ['ELITE',        txt('elite1')],
  ['SOLANO',       txt('solano1')],
  ['MIGUELACHO',   txt('miguelacho1')],
  ['UNICAMBIOS',   txt('unicambios1')],
  ['CABALLO',      txt('caballo1')],
  ['CAMBIOS RENE', msgCambiosRene],
];
for (const [esp, m] of pruebasProv) {
  const r = interpretar(m)[0].json;
  chk(r.accion === 'ia' && r.nombreConocido === esp, `reconoce ${esp} sin Redis`, `-> ${r.nombreConocido || '(ninguno)'}`);
}

// JESUS: por nombre, Venezuela, Bs o Bolivares
for (const m of ['Jesus\n960', 'Venezuela 960', 'bs 960', 'bolivares 960']) {
  const r = interpretar(m)[0].json;
  const f = (r.filas || []).find(x => x.Pais === 'Venezuela');
  const ok = r.accion === 'nuevo' && f && f['Tasa Envio'] === 960 && f['Tasa Recibo'] === 980 && r.provPorPais?.Venezuela === 'JESUS';
  chk(ok, `JESUS (${m.replace(/\n/g, ' / ')})`, `-> ${f ? f['Tasa Envio'] + '/' + f['Tasa Recibo'] : r.accion} [${r.provPorPais?.Venezuela}]`);
}

console.log('');
console.log('=== 2) Parser con formato 2 listas (ENVIO arriba, RECIBIR abajo) ===');
const borradorDosListas = `ENVIO
Colombia 3200
Venezuela 960
México 18.75

RECIBIR
Colombia 3240
Venezuela 985
Perú 3.55`;

const r2 = interpretar(borradorDosListas)[0].json;
const byP = Object.fromEntries((r2.filas || []).map(f => [f.Pais, f]));
chk(r2.accion === 'nuevo', 'borrador 2 listas se resuelve sin IA', `-> ${r2.accion}`);
chk(byP['Colombia']?.['Tasa Envio'] === 3200 && byP['Colombia']?.['Tasa Recibo'] === 3240, 'Colombia toma envio 3200 y recibo 3240 (pisa +25)', JSON.stringify(byP['Colombia']));
chk(byP['Venezuela']?.['Tasa Envio'] === 960 && byP['Venezuela']?.['Tasa Recibo'] === 985, 'Venezuela toma envio 960 y recibo 985 (pisa +20)', JSON.stringify(byP['Venezuela']));
chk(byP['México']?.['Tasa Envio'] === 18.75 && byP['México']?.['Tasa Recibo'] === undefined, 'Mexico solo envio 18.75', JSON.stringify(byP['México']));
chk(byP['Perú']?.['Tasa Envio'] === undefined && byP['Perú']?.['Tasa Recibo'] === 3.55, 'Peru solo recibo 3.55 (sin "r")', JSON.stringify(byP['Perú']));
chk(/1\. ENVÍO/.test(r2.resumen) && /2\. RECIBIR/.test(r2.resumen), 'resumen del parser sale en 2 listas');

console.log('');
console.log(fallos ? `❌ ${fallos} fallaron` : '✅ Todas las pruebas pasaron');
if (fallos) process.exit(1);
