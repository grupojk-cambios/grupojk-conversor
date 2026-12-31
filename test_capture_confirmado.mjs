// Prueba del CAPTURE CONFIRMADO (31/12): el emoji del equipo en "Captures USDT" pasa al mensaje del cliente en su grupo.
// Corre el codigo real de workflow_mayor.json siguiendo sus conexiones, con Redis, Supabase, WhatsApp y el reloj de mentira.
// Todos los datos son INVENTADOS: el repositorio es publico.
// Correr con:  node test_capture_confirmado.mjs
import { readFileSync } from 'fs';
const wf = JSON.parse(readFileSync('workflow_mayor.json', 'utf8').replace(/^\uFEFF/, ''));
const nodo = n => wf.nodes.find(x => x.name === n);
const sale = (n, i) => ((((wf.connections[n] || {}).main || [])[i || 0]) || []).map(c => c.node);
let fallos = 0;
const chk = (ok, que, detalle) => { if (!ok) fallos++; console.log('  ' + (ok ? 'OK   ' : 'FALLO') + ' ' + que + (ok ? '' : '   -> ' + JSON.stringify(detalle))); };

const CLIENTE = '120363000000000001@g.us', CAPT = '120363000000000099@g.us', BANCO = '120363000000000003@g.us';
const G_CAPT = { grupo_jid: CAPT, nombre: 'Captures USDT', tipo: 'destino', activo: true };
const G_BANCO = { grupo_jid: BANCO, nombre: 'PICHINCHA', tipo: 'destino', activo: true };
const T0 = 1767200000;                        // segundos
const CAP = '3EB0AAAA0001', FOTO = 'FOTOCLIENTE1';
const PUB = extra => Object.assign({ cliente_jid: CLIENTE, id_msg_cliente: FOTO, autor_jid: '700000000000001@lid', de_mi: false, nombre: 'ANA PRUEBA', detalle: '352.33$ · Banco Prueba', fecha: '2025-12-31T16:53:00.000Z', publicar: true }, extra || {});
const PAGO = { id: 9, tipo: 'pago', estado: 'ok', monto_usd: '352.33' };

// eventos: [{ s: segundo en que se marco, llega: segundo en que le llega al bot, emoji, de, ... }]
function mundo(eventos, o = {}) {
  const redis = o.redis || { ['capturaPub:' + CAP]: JSON.stringify(PUB(o.pub)) }, enviados = [], consultas = [], cola = [], visitas = [];
  if (o.sinPub) delete redis['capturaPub:' + CAP];
  let ahora = 0, seq = 0;
  for (const e of eventos) cola.push({ t: e.llega ?? e.s, n: ++seq, hacer: () => empezar(e) });
  const RealNow = Date.now;
  Date.now = () => (T0 + ahora) * 1000;
  function empezar(e) {
    const g = e.grupo || G_CAPT, id = e.id || ('A5MARCA' + String(e.s).padStart(4, '0') + (e.de || 'ope1')), sobre = e.sobre || CAP;
    const data = { key: { remoteJid: g.grupo_jid, fromMe: !!e.fromMe, id, participant: (e.de || 'ope1') + '@lid' }, pushName: 'Prueba', messageTimestamp: T0 + e.s,
      message: e.cita !== undefined ? { conversation: e.cita } : { reactionMessage: { key: { remoteJid: g.grupo_jid, fromMe: true, id: sobre }, text: e.emoji, senderTimestampMs: { low: (e.ms ?? 5) | 0, high: 418, unsigned: false } } } };
    if (e.cita !== undefined) data.contextInfo = { stanzaId: sobre };
    const hechos = { 'Cuando lo Llama el Bot': [{ json: { grupo: g, data } }] };
    correr('Entender Cobro', hechos['Cuando lo Llama el Bot'], hechos);
  }
  function correr(n, items, hechos) {
    if (n === 'Marcar Cobro') { visitas.push('Marcar Cobro'); return; }        // el camino de los RST sigue aparte (sus pruebas son otras)
    const $ = k => { if (!hechos[k]) throw new Error('nodo sin correr ' + k); return { first: () => hechos[k][0], all: () => hechos[k] }; };
    const x = nodo(n), p = x.parameters, j = (items[0] || {}).json || {};
    const expr = t => typeof t === 'string' && t.startsWith('={{') ? new Function('$json', '$', 'return (' + t.slice(3, t.lastIndexOf('}}')) + ')')(j, $) : t;
    let out = items, rama = 0; visitas.push(n);
    if (x.type.endsWith('.wait')) { cola.push({ t: ahora + 60, n: ++seq, hacer: () => seguir(n, items, 0, hechos) }); return; }
    if (x.type.endsWith('.code')) out = new Function('$input', '$', p.jsCode)({ first: () => items[0], all: () => items }, $);
    else if (x.type.endsWith('.if')) rama = expr(p.conditions.boolean[0].value1) === true ? 0 : 1;
    else if (x.type.endsWith('.redis')) {
      const k = expr(p.key);
      if (o.redisCaido) out = [{ json: { error: 'redis' } }];
      else if (p.operation === 'get') out = [{ json: { [p.propertyName]: p.keyType === 'hash' ? Object.assign({}, redis[k]) : (redis[k] ?? null) } }];
      else if (p.operation === 'incr') { redis[k] = (redis[k] || 0) + 1; out = [{ json: { [k]: redis[k] } }]; }
      else { if (p.keyType !== 'hash' || !p.expire) throw new Error('se esperaba una lista que vence'); redis[k] = Object.assign(redis[k] || {}, JSON.parse(expr(p.value))); }
    } else if (x.type.endsWith('.supabase')) {
      if (p.operation !== 'getAll') throw new Error('esta fila solo lee');
      consultas.push(p.tableId + '?' + expr(p.filterString)); out = o.supaCaido ? [{ json: { error: 'x' } }] : (o.movs || [{}]).map(json => ({ json }));
    } else if (x.type.endsWith('.httpRequest')) {
      const falla = /sendReaction/.test(p.url) && o.fallan > 0; if (falla) o.fallan--;
      enviados.push(Object.assign({ s: ahora, a: p.url.split('/').slice(-2)[0], falla }, JSON.parse(expr(p.jsonBody)))); out = [{ json: falla ? { error: 'x' } : {} }];
    }
    seguir(n, out, rama, hechos);
  }
  function seguir(n, out, rama, hechos) {
    hechos[n] = out;
    if (out.length) for (const s of sale(n, rama).sort((a, b) => nodo(a).position[1] - nodo(b).position[1])) correr(s, out, hechos);
  }
  try { while (cola.length) { cola.sort((a, b) => a.t - b.t || a.n - b.n); const c = cola.shift(); ahora = c.t; c.hacer(); } } finally { Date.now = RealNow; }
  return { marcas: enviados.filter(e => e.a === 'sendReaction'), avisos: enviados.filter(e => e.a === 'sendText'), consultas, visitas, redis };
}
const lee = r => r.marcas.map(m => m.reaction + '@' + m.s).join();

console.log('=== 1) Cualquier emoji = cayó; la X = no cayó ===');
for (const e of ['👍🏼', '✅', '❤️', '💵']) { const r = mundo([{ s: 0, emoji: e }]); chk(lee(r) === '✅@60' && !r.avisos.length, e + ' -> ✅ al minuto, sin aviso', r.marcas); }
{
  const r = mundo([{ s: 0, emoji: '👍' }]), k = r.marcas[0].key;
  chk(k.remoteJid === CLIENTE && k.id === FOTO && k.participant === '700000000000001@lid' && k.fromMe === false, 'la marca va a ESE mensaje del cliente, en su grupo', k);
  chk(r.visitas.indexOf('2.2 Guardar Marca') < r.visitas.indexOf('Marcar Cobro'), 'se anota de una, antes del camino de los RST', r.visitas);
}
for (const e of ['❌', '✖️']) { const r = mundo([{ s: 0, emoji: e }], { movs: [PAGO] }); chk(lee(r) === '❌@60' && r.avisos.length === 1, e + ' -> ❌ y un aviso', r); }
{
  const a = m => mundo([{ s: 0, emoji: '❌' }], m).avisos[0].text;
  const r = mundo([{ s: 0, emoji: '❌' }], { movs: [PAGO] }), t = r.avisos[0].text;
  chk(/ANA PRUEBA \(31\/12 11:53\): 352\.33\$ · Banco Prueba/.test(t) && /YA está sumado a su saldo \(352\.33\$\) y NO lo resté/.test(t), 'el aviso dice nombre, monto y que ya estaba sumado', t);
  chk(r.consultas.join() === 'movimientos_mayor?tipo=eq.pago&grupo_jid=eq.' + CLIENTE + '&mensaje_id=eq.' + FOTO, 'solo LEE el saldo: ese pago de ese grupo', r.consultas);
  chk(/no está sumado a su saldo/.test(a({ movs: [{}] })), 'si no estaba sumado, lo dice');
  chk(/ya estaba anulado/.test(a({ movs: [Object.assign({}, PAGO, { estado: 'anulado' })] })), 'si ya estaba anulado, lo dice');
  chk(/No pude ver/.test(a({ supaCaido: true })), 'si Supabase no contesta, no inventa');
}

console.log('=== 2) Cambian el emoji ===');
{
  let r = mundo([{ s: 0, emoji: '👍' }, { s: 30, emoji: '❌' }]); chk(lee(r) === '❌@90' && r.avisos.length === 1, 'antes del minuto: solo sale la última (❌)', lee(r));
  r = mundo([{ s: 0, emoji: '❌' }, { s: 59, emoji: '👍' }]); chk(lee(r) === '✅@119' && !r.avisos.length, 'X por error corregida a los 59 s: ni ❌ ni aviso', lee(r));
  r = mundo([{ s: 0, emoji: '👍' }, { s: 300, emoji: '❌' }]); chk(lee(r) === '✅@60,❌@360' && r.avisos.length === 1, 'después del minuto: cambia la marca del cliente', lee(r));
  r = mundo([{ s: 0, emoji: '❌' }, { s: 300, emoji: '✅' }, { s: 600, emoji: '❌' }]); chk(lee(r) === '❌@60,✅@360,❌@660' && r.avisos.length === 1, 'X, bien, X otra vez: el aviso sale UNA sola vez', [lee(r), r.avisos.length]);
  r = mundo([{ s: 10, emoji: '✅' }, { s: 5, llega: 40, emoji: '❌' }]); chk(lee(r) === '✅@70' && !r.avisos.length, 'una marca vieja que llega tarde no pisa la más nueva', lee(r));
  r = mundo([{ s: 10, emoji: '✅' }, { s: 5, llega: 200, emoji: '❌' }]); chk(lee(r) === '✅@70', '...ni siquiera minutos después', lee(r));
  r = mundo([{ s: 0, emoji: '❌', ms: 900, id: 'A5Z' }, { s: 0, emoji: '✅', ms: 100, id: 'A5B' }]); chk(lee(r) === '❌@60', 'dos en el mismo segundo: vale la del teléfono más nueva', lee(r));
}

console.log('=== 3) Quitan el emoji ===');
{
  let r = mundo([{ s: 0, emoji: '👍' }, { s: 20, emoji: '' }]); chk(!r.marcas.length, 'antes del minuto: no se marca nada', lee(r));
  r = mundo([{ s: 0, emoji: '👍' }, { s: 200, emoji: '' }]); chk(lee(r) === '✅@60,@260', 'después: se le quita al cliente', lee(r));
  r = mundo([{ s: 0, emoji: '👍', de: 'ope1' }, { s: 100, emoji: '❤️', de: 'ope2' }, { s: 200, emoji: '', de: 'ope1' }]); chk(lee(r) === '✅@60', 'si queda el emoji de otra persona, la marca sigue', lee(r));
}

console.log('=== 4) Repetidas y fallas ===');
{
  let r = mundo([{ s: 0, emoji: '👍', de: 'ope1' }, { s: 100, emoji: '✅', de: 'ope2' }]); chk(lee(r) === '✅@60', 'dos personas marcan lo mismo: una sola marca', lee(r));
  r = mundo([{ s: 0, emoji: '👍' }, { s: 100, emoji: '✅' }], { fallan: 1 }); chk(r.marcas.map(m => m.falla).join() === 'true,false', 'si WhatsApp falló, la marca siguiente lo reintenta', r.marcas);
  r = mundo([{ s: 0, emoji: '👍' }], { redisCaido: true }); chk(!r.marcas.length && r.visitas.includes('Marcar Cobro'), 'sin Redis no se marca nada, y los RST siguen', r.visitas);
}

console.log('=== 5) Lo que NO marca ===');
{
  const nada = (que, ev, o) => { const r = mundo([Object.assign({ s: 0, emoji: '✅' }, ev)], o); chk(!r.marcas.length && !r.avisos.length, que, r.marcas); return r; };
  nada('un capture que pasó una persona (id de teléfono)', { sobre: 'A56A5CB83F829CBB' });
  nada('uno de WhatsApp Web que no es del bot', { sobre: '3EB0BBBB0002' });
  nada('un capture del bot de antes del cambio', {}, { sinPub: true });
  nada('el cliente está sin publicar', {}, { pub: { publicar: false } });
  nada('la reacción del propio bot', { fromMe: true, id: '3EB0CCCC0003' });
  nada('la ❌ del propio bot', { fromMe: true, id: '3EB0CCCC0004', emoji: '❌' });
  nada('citar con texto "pagado"', { cita: 'pagado' });
  nada('citar con texto "este nada"', { cita: 'este nada' });
  const r = nada('una reacción en un grupo de banco (RST)', { grupo: G_BANCO }); chk(r.visitas.join() === 'Entender Cobro,2.1 Marca en Captures,Marcar Cobro', '...el RST sigue su camino de siempre, de una', r.visitas);
  const c = mundo([{ s: 0, emoji: '✅', grupo: { grupo_jid: CLIENTE, nombre: 'Ana Prueba PEDIDOS', tipo: 'cliente' }, fromMe: true, id: '3EB0DDDD0005', sobre: FOTO }]);
  chk(c.visitas.join() === 'Entender Cobro', 'el ✅ que el bot deja en el grupo del cliente no dispara nada', c.visitas);
}
chk(lee(mundo([{ s: 0, emoji: '✅', fromMe: true }])) === '✅@60', 'el emoji de Kelvin desde su teléfono sí vale');
chk(lee(mundo([{ s: 0, cita: '👍🏼' }])) === '✅@60' && lee(mundo([{ s: 0, cita: '❌' }])) === '❌@60', 'citar el capture con solo un emoji también vale');

console.log('=== 6) Lo que se anota al pasarlo a Captures ===');
{
  const armar = (acc, resp) => new Function('$input', '$', nodo('Armar Mapa').parameters.jsCode)({ all: () => [{ json: resp || { key: { id: CAP } } }] },
    n => n === 'Decidir Publicacion' ? { itemMatching: () => ({ json: acc }) } : { first: () => ({ json: { grupo: {} } }) }).map(i => i.json);
  const m = armar({ etapa: 'captures', jid: CAPT, capturaPub: PUB() });
  chk(m.length === 1 && m[0].clave === 'capturaPub:' + CAP && m[0].ttl === 7 * 86400 && JSON.parse(m[0].valor).id_msg_cliente === FOTO, 'solo su clave propia, 7 días (nada en mayorPub)', m);
  chk(!armar({ etapa: 'captures', jid: CAPT, capturaPub: PUB() }, { error: 'x' }).length, 'si no salió a Captures, no se anota');
  const rst = armar({ etapa: 'banco', jid: BANCO, mapa: { cliente_jid: CLIENTE, id_msg_cliente: 'RST1' } }).map(x => x.clave).join();
  chk(rst === 'mayorPub:' + CAP + ',pubCli:' + CLIENTE + ':RST1', 'un RST se anota igual que antes', rst);
  const d = nodo('Decidir Publicacion').parameters.jsCode;
  chk((d.match(/etapa: 'captures'/g) || []).length === 2 && (d.match(/capturaPub: capturaDelCliente\(/g) || []).length === 2, 'los dos envíos a Captures (foto y pago por escrito) llevan de quién son');
}
console.log(fallos ? '\nFALLARON ' + fallos : '\nTODO BIEN');
process.exit(fallos ? 1 : 0);
