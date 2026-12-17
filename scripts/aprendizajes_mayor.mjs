// LO QUE KELVIN LE ENSENO AL BOT DEL MAYOR (16/12).
//
// Kelvin cita en "Notificaciones Clientes" un aviso del mayor y escribe lo que el bot debe saber. El workflow
// "Mayor: aprender de avisos" lo clasifica (forma_pago / correccion / arreglo / nota) y lo guarda en Supabase
// (aprendizajes_mayor). Este script lo lee de las EJECUCIONES de ese workflow en n8n (no necesita la llave de
// Supabase) y lo deja en "Entrenamiento para el bot\informes\AAAA-MM-DD_aprendizajes.md" para la revision diaria.
//
// Desde el 16/12 trae TODO lo que Kelvin responde a mensajes del bot en avisos: [MAYOR], [VIGILANTE], [REGISTRO DE NUEVOS] y
// [DETAL / OTRO]. La revision del mayor toma las dos primeras; la de los chats del detal, las otras.
//
// Uso (desde la raiz del proyecto):   node scripts/aprendizajes_mayor.mjs [horas]     (por defecto, las ultimas 30 h)
//
// Solo LEE. Tapa los numeros largos (cuentas, cedulas, telefonos). La carpeta "Entrenamiento para el bot" no se sube a GitHub.

import fs from 'fs';
import os from 'os';
import path from 'path';

const WORKFLOW_ID = 'lzEUawTlOq6SDSg7';           // "Mayor: aprender de avisos"
const horas = Number(process.argv[2]) > 0 ? Number(process.argv[2]) : 30;

const raw = fs.readFileSync(path.join(os.homedir(), '.claude.json'), 'utf8');
let base = (raw.match(/"N8N_API_URL"\s*:\s*"([^"]+)"/) || [])[1];
const key = (raw.match(/"N8N_API_KEY"\s*:\s*"([^"]+)"/) || [])[1];
if (!base || !key) { console.error('No encuentro N8N_API_URL / N8N_API_KEY en .claude.json'); process.exit(1); }
base = base.replace(/\/$/, ''); if (!/\/api\/v1$/.test(base)) base += '/api/v1';
const H = { 'X-N8N-API-KEY': key };

const tapar = s => String(s == null ? '' : s).replace(/\d{7,}/g, m => m.slice(0, 2) + '…' + m.slice(-2)).replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '(correo)');
const horaEc = iso => new Date(Date.parse(iso) - 5 * 3600000).toISOString().slice(0, 16).replace('T', ' ');
const desde = Date.now() - horas * 3600000;
// de donde vino lo que cito Kelvin: el mayor (aviso), el vigilante, el registro de nuevos o cualquier otro mensaje del bot (detal)
const origenDe = e => e === 'vigilante' ? 'VIGILANTE' : e === 'registro' ? 'REGISTRO DE NUEVOS' : e === 'general' ? 'DETAL / OTRO' : e ? 'MAYOR' : '?';

const filas = [];
let cursor = '';
for (let p = 0; p < 20; p++) {
  const r = await (await fetch(base + '/executions?workflowId=' + WORKFLOW_ID + '&includeData=true&limit=50' + (cursor ? '&cursor=' + cursor : ''), { headers: H, signal: AbortSignal.timeout(120000) })).json();
  let fin = false;
  for (const e of r.data || []) {
    if (Date.parse(e.startedAt) < desde) { fin = true; continue; }
    const rd = (((e.data || {}).resultData || {}).runData) || {};
    const out = n => (rd[n] && rd[n][0].data && rd[n][0].data.main && rd[n][0].data.main[0]) ? rd[n][0].data.main[0].map(i => i.json) : [];
    const entrada = out('Cuando lo Llama el Bot')[0] || {};
    let d = out('Decidir Aprendizaje')[0];
    if (d && !d.fila) d = null;        // un 'ok' / 'gracias': solo la reaccion, no se guarda
    const g = out('Guardar Aprendizaje')[0] || {};
    const resp = (out('Armar Respuesta')[0] || {}).texto || '';
    filas.push({
      hora: horaEc(e.startedAt), estadoEjec: e.status,
      tipo: d ? d.tipo : (rd['Decidir Aprendizaje'] ? 'nada' : 'sin llegar a clasificar'),
      grupo: d ? (d.fila.grupo_nombre || '') : '', instruccion: d ? (d.fila.instruccion || '') : (entrada.texto || (entrada.audio ? '🎤 (audio)' : '')),
      resumen: d ? (d.fila.resumen || '') : '', origen: origenDe(d ? d.fila.aviso_etapa : ''), aviso: d ? (d.fila.aviso_texto || '') : '',
      guardado: d ? (g.id ? 'id ' + g.id : 'NO (' + tapar((g.error && (g.error.message || g.error)) || 'sin respuesta').slice(0, 80) + ')') : '-',
      respuesta: resp
    });
  }
  cursor = r.nextCursor; if (!cursor || fin) break;
}
filas.sort((a, b) => a.hora < b.hora ? -1 : 1);

const hoy = horaEc(new Date().toISOString()).slice(0, 10);
const lineas = ['# Lo que Kelvin le enseñó al bot del mayor (últimas ' + horas + ' h, hasta ' + horaEc(new Date().toISOString()) + ')', ''];
if (!filas.length) lineas.push('Nada: Kelvin no citó ningún aviso del mayor en este tiempo.');
const cuenta = {};
for (const f of filas) cuenta[f.tipo] = (cuenta[f.tipo] || 0) + 1;
if (filas.length) lineas.push('Total: ' + filas.length + ' (' + Object.entries(cuenta).map(([k, v]) => k + ' ' + v).join(', ') + ')', '');
for (const f of filas) {
  lineas.push('## ' + f.hora + ' — [' + f.origen + '] ' + f.tipo.toUpperCase() + (f.grupo ? ' — ' + tapar(f.grupo) : '') + (f.estadoEjec !== 'success' ? ' — ⚠️ ejecución ' + f.estadoEjec : ''));
  lineas.push('- Kelvin escribió: "' + tapar(f.instruccion).slice(0, 400) + '"');
  if (f.resumen) lineas.push('- El bot entendió: ' + tapar(f.resumen));
  if (f.aviso) lineas.push('- Aviso que citó: "' + tapar(f.aviso).replace(/\n/g, ' / ').slice(0, 300) + '"');
  lineas.push('- Guardado en Supabase: ' + f.guardado);
  if (f.respuesta) lineas.push('- Le contestó: "' + tapar(f.respuesta).replace(/\n/g, ' / ') + '"');
  lineas.push('');
}
const texto = lineas.join('\n');
const dir = path.join('Entrenamiento para el bot', 'informes');
fs.mkdirSync(dir, { recursive: true });
const archivo = path.join(dir, hoy + '_aprendizajes.md');
fs.writeFileSync(archivo, texto);
console.log(texto);
console.log('\n(guardado en ' + archivo + ')');
