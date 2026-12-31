// Prueba del CAPTURE CONFIRMADO (31/12): el emoji del equipo en "Captures USDT" pasa al mensaje del cliente en su grupo, y la X
// resta ese pago del saldo (si la cambian o la quitan, lo vuelve a sumar).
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
const PAGO = { id: 9, grupo_jid: CLIENTE, mensaje_id: FOTO, tipo: 'pago', estado: 'ok', origen: 'bot', monto_usd: '352.33' };
// Otros movimientos del mismo cliente: nunca se tocan. Con el pago: 352.33 + 100 - 300 = 152.33 a favor; sin el, debe 200.
const OTROS = [{ id: 1, grupo_jid: CLIENTE, mensaje_id: 'OTRA', tipo: 'pago', estado: 'ok', origen: 'bot', monto_usd: '100.00' }, { id: 2, grupo_jid: CLIENTE, mensaje_id: 'PED1', tipo: 'pedido', estado: 'ok', origen: 'bot', monto_usd: '300.00' }];
const saldoDe = (movs, g) => Math.round(movs.filter(m => m.grupo_jid === g && m.estado === 'ok').reduce((a, m) => a + (m.tipo === 'pedido' ? -1 : 1) * Number(m.monto_usd), 0) * 100) / 100;

// eventos: [{ s: segundo en que se marco, llega: segundo en que le llega al bot, emoji, de, ... }]
function mundo(eventos, o = {}) {
  const redis = o.redis || { ['capturaPub:' + CAP]: JSON.stringify(PUB(o.pub)) }, enviados = [], consultas = [], cola = [], visitas = [], cambios = [];
  const movs = (o.movs || []).map(m => Object.assign({}, m)); let supa = 0;
  if (o.sinPub) delete redis['capturaPub:' + CAP];
  let ahora = 0, seq = 0;
  for (const e of eventos) cola.push({ t: e.llega ?? e.s, n: ++seq, hacer: () => e.noCayo ? correr('Armar Anulacion', [{ json: { anulaciones: [{ grupo_jid: CLIENTE, mensaje_id: FOTO }] } }], {}) : empezar(e) });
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
      supa++;
      const falla = o.supaCaido || (o.fallaEn && o.fallaEn(n, p.operation)), casa = (m, k, v) => String(m[k]) === String(v);
      if (p.operation === 'getAll') {
        const f = expr(p.filterString); consultas.push(p.tableId + '?' + f);
        const cond = f.split('&').map(c => { const [k, v] = c.split('=eq.'); return [k, v]; });
        out = p.tableId === 'saldo_mayor' ? [{ json: movs.some(m => casa(m, 'grupo_jid', cond[0][1])) ? { grupo_jid: cond[0][1], saldo_corrido: String(saldoDe(movs, cond[0][1])) } : {} }]
          : movs.filter(m => cond.every(([k, v]) => casa(m, k, v))).map(m => ({ json: Object.assign({}, m) }));
      } else {
        if (p.operation !== 'update' || p.tableId !== 'movimientos_mayor' || p.filterType !== 'manual' || p.matchType !== 'allFilters') throw new Error('cambio inesperado en ' + n);
        const cond = p.filters.conditions.map(c => { if (c.condition !== 'eq') throw new Error('condicion'); return [c.keyName, expr(c.keyValue)]; });
        out = [];
        if (!falla || o.escribeIgual) for (const m of movs.filter(m => cond.every(([k, v]) => casa(m, k, v)))) {
          const era = m.estado; for (const c of p.fieldsUi.fieldValues) m[c.fieldId] = expr(c.fieldValue);
          if (!['ok', 'anulado'].includes(m.estado) || !['bot', 'manual'].includes(m.origen)) throw new Error('la tabla no acepta ese valor');
          if (era !== m.estado) cambios.push((m.estado === 'ok' ? '+' : '-') + m.monto_usd + '@' + ahora); out.push({ json: Object.assign({}, m) });
        }
      }
      if (falla) out = [{ json: { error: 'x' } }];
      if (!out.length && x.alwaysOutputData) out = [{ json: {} }];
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
  return { marcas: enviados.filter(e => e.a === 'sendReaction'), avisos: enviados.filter(e => e.a === 'sendText'), consultas, visitas, redis, cambios, movs, supa, saldo: saldoDe(movs, CLIENTE) };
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
  const a = m => mundo([{ s: 0, emoji: '❌' }], m), txt = m => a(m).avisos[0].text;
  let r = a({ movs: [PAGO, ...OTROS] }), t = r.avisos[0].text;
  chk(/ANA PRUEBA \(31\/12 11:53\): 352\.33\$ · Banco Prueba/.test(t) && /Le resté 352\.33\$ de su saldo\. Su saldo queda en 200\$ que debe\./.test(t) && !/NO lo resté|escriban/.test(t), 'el aviso dice nombre, cuánto restó y cómo queda el saldo', t);
  chk(r.saldo === -200 && r.cambios.join() === '-352.33@60' && r.movs.filter(m => m.id !== 9).every(m => m.estado === 'ok' && m.origen === 'bot'), 'resta justo ese pago; los demás movimientos no se tocan', r.movs);
  chk(r.movs[0].monto_usd === '352.33', 'el monto guardado no se recalcula');
  const pub = t => /@g\.us|\d{9,}/.test(t); chk(!pub(t), 'el aviso no lleva ids', t);
  r = a({ movs: [PAGO, Object.assign({}, PAGO, { id: 10, monto_usd: '50.50' }), Object.assign({}, PAGO, { id: 11, tipo: 'pedido', monto_usd: '20' })] });
  chk(/Le resté 402\.83\$/.test(r.avisos[0].text) && r.movs[2].estado === 'ok', 'si ese mensaje sumó dos pagos, resta los dos (y nunca un pedido)', r.avisos);
  r = a({ movs: [...OTROS, { ...PAGO, id: 12, grupo_jid: 'otro@g.us' }] }); chk(!r.cambios.length && /no estaba sumado a su saldo: no resté nada/.test(r.avisos[0].text), 'si no se había sumado, no resta y lo dice', r);
  chk(/ya estaba anulado: no resté nada más/.test(txt({ movs: [Object.assign({}, PAGO, { estado: 'anulado' })] })), 'si ya estaba anulado con "no cayó", no resta otra vez');
}

console.log('=== 1b) El saldo sigue a la marca ===');
{
  const M = { movs: [PAGO, ...OTROS] }, X = (s, de) => ({ s, emoji: '❌', de }), OK = (s, de) => ({ s, emoji: '👍', de }), Q = (s, de) => ({ s, emoji: '', de });
  let r = mundo([OK(0)], M); chk(!r.cambios.length && !r.avisos.length && r.saldo === 152.33, 'un emoji normal no mueve el saldo ni avisa', r.cambios);
  r = mundo([X(0), OK(300)], M); chk(r.cambios.join() === '-352.33@60,+352.33@360' && r.saldo === 152.33 && r.avisos.length === 2 && /Le volví a sumar 352\.33\$ a su saldo\. Su saldo queda en 152\.33\$ a favor/.test(r.avisos[1].text) && /Cambiaron la X/.test(r.avisos[1].text), 'cambian la X por otro emoji: vuelve a sumar y avisa', [r.cambios, r.avisos]);
  r = mundo([X(0), Q(300)], M); chk(r.saldo === 152.33 && lee(r) === '❌@60,@360' && /Quitaron la X/.test(r.avisos[1].text) && /le quité la ❌/.test(r.avisos[1].text), 'quitan la X: vuelve a sumar y avisa', r.avisos);
  r = mundo([X(0), Q(30)], M); chk(!r.cambios.length && !r.avisos.length, 'X quitada antes del minuto: no pasa nada', r.cambios);
  r = mundo([X(0, 'ope1'), X(100, 'ope2'), X(200, 'ope1')], M); chk(r.cambios.length === 1 && r.avisos.length === 1 && r.saldo === -200, 'X repetida y de dos personas: una sola resta y un aviso', [r.cambios, r.avisos.length]);
  r = mundo([X(0, 'ope1'), X(0, 'ope2')], M); chk(r.cambios.length === 1 && r.avisos.length === 1, 'dos X en el mismo segundo: una sola resta', r.cambios);
  r = mundo([X(0, 'ope1'), X(100, 'ope2'), Q(200, 'ope1')], M); chk(r.saldo === -200 && lee(r) === '❌@60', 'una quita su X y queda la de la otra: sigue restado', r.cambios);
  r = mundo([X(0, 'ope1'), X(100, 'ope2'), Q(200, 'ope1'), Q(300, 'ope2')], M); chk(r.saldo === 152.33 && r.cambios.length === 2, '...y cuando quitan las dos, vuelve a sumar una vez', r.cambios);
  r = mundo([OK(0, 'ope1'), X(100, 'ope2'), Q(200, 'ope2')], M); chk(r.saldo === 152.33 && lee(r) === '✅@60,❌@160,✅@260', 'marca y saldo coinciden con dos personas', [lee(r), r.cambios]);
  r = mundo([X(0), OK(300), X(600), OK(900)], M); chk(r.cambios.length === 4 && r.saldo === 152.33 && r.avisos.length === 4, 'X, bien, X, bien: cada vez que se mueve plata, avisa', [r.cambios, r.avisos.length]);
  r = mundo([X(10), { s: 5, llega: 200, emoji: '👍' }], M); chk(r.saldo === -200 && r.cambios.length === 1, 'una marca vieja que llega tarde no mueve el saldo', r.cambios);
}

console.log('=== 1c) La X y "no cayó" ===');
{
  const M = { movs: [PAGO, ...OTROS] }, NC = s => ({ s, noCayo: true });
  let r = mundo([NC(0)], M); chk(r.saldo === -200 && r.movs.filter(m => m.estado === 'anulado').length === 1, '"no cayó" solo sigue restando como siempre', r.cambios);
  r = mundo([{ s: 0, emoji: '❌' }, NC(200)], M); chk(r.cambios.length === 1 && r.saldo === -200, 'X y luego "no cayó": una sola resta', r.cambios);
  r = mundo([NC(0), { s: 100, emoji: '❌' }], M); chk(r.cambios.length === 1 && r.saldo === -200 && /no resté nada más/.test(r.avisos[0].text), '"no cayó" y luego X: una sola resta', r.cambios);
  r = mundo([{ s: 0, emoji: '❌' }, NC(200), { s: 300, emoji: '' }], M); chk(r.saldo === -200 && r.cambios.length === 1 && /No lo volví a sumar/.test(r.avisos[1].text), 'X, "no cayó" y quitan la X: NO vuelve a sumar', [r.cambios, r.avisos]);
  r = mundo([NC(0), { s: 100, emoji: '❌' }, { s: 300, emoji: '👍' }], M); chk(r.saldo === -200 && r.cambios.length === 1, '"no cayó", X y otro emoji: tampoco', r.cambios);
  r = mundo([{ s: 0, emoji: '❌' }, NC(30)], M); chk(r.saldo === -200 && r.cambios.length === 1, '"no cayó" mientras se espera el minuto: una sola resta', r.cambios);
}

console.log('=== 1d) Fallas: nunca dice que restó si no lo ve ===');
{
  const M = x => Object.assign({ movs: [PAGO, ...OTROS] }, x), X = { s: 0, emoji: '❌' };
  let r = mundo([X], M({ supaCaido: true })); chk(!r.cambios.length && /No pude comprobar/.test(r.avisos[0].text) && !/Le resté/.test(r.avisos[0].text), 'Supabase caído: lo dice', r.avisos);
  r = mundo([X], M({ fallaEn: (n, op) => op === 'update' })); chk(r.saldo === 152.33 && /NO pude restarlo de su saldo \(352\.33\$ siguen sumados\)/.test(r.avisos[0].text), 'no se pudo escribir: dice que NO restó', r.avisos);
  r = mundo([X], M({ fallaEn: (n, op) => op === 'update', escribeIgual: true })); chk(r.saldo === -200 && /Le resté 352\.33\$/.test(r.avisos[0].text), 'dio error pero sí quedó escrito: dice lo que quedó', r.avisos);
  let veces = 0; r = mundo([X, { s: 100, emoji: '❌', de: 'ope2' }], M({ fallaEn: (n, op) => op === 'update' && ++veces === 1 })); chk(r.saldo === -200 && r.cambios.length === 1 && lee(r) === '❌@60' && r.avisos.length === 2, 'si falló, otra X lo intenta de nuevo sin repetir la marca', [r.cambios, lee(r)]);
  r = mundo([X], M({ fallaEn: n => n === '2.10 Leer Saldo' })); chk(/Le resté 352\.33\$ de su saldo\.\n/.test(r.avisos[0].text) && !/queda en/.test(r.avisos[0].text), 'si no se puede leer el saldo, no lo inventa', r.avisos);
  r = mundo([X], M({ fallan: 1 })); chk(r.saldo === -200 && /no pude cambiarle la marca/.test(r.avisos[0].text), 'si WhatsApp falla, el saldo queda bien y lo dice', r.avisos);
  veces = 0; r = mundo([X, { s: 300, emoji: '' }], M({ fallaEn: (n, op) => op === 'update' && ++veces === 2 })); chk(r.saldo === -200 && /NO pude volver a sumarlo/.test(r.avisos[1].text), 'si no pudo volver a sumar, lo dice', r.avisos);
  r = mundo([X], { sinPub: true, movs: [PAGO] }); chk(!r.supa && r.saldo === 352.33, 'un capture que no pasó el bot no toca el saldo');
  r = mundo([{ s: 0, emoji: '' }], { redis: { ['capturaPub:' + CAP]: JSON.stringify(PUB()), ['capturaMarcas:' + CAP]: { puesta: '❌' } }, movs: [PAGO, ...OTROS] });
  chk(!r.cambios.length && r.saldo === 152.33 && !r.avisos.length, 'una X de antes de este cambio (que no restó): al quitarla no suma de más', r);
}

console.log('=== 2) Cambian el emoji ===');
{
  let r = mundo([{ s: 0, emoji: '👍' }, { s: 30, emoji: '❌' }]); chk(lee(r) === '❌@90' && r.avisos.length === 1, 'antes del minuto: solo sale la última (❌)', lee(r));
  r = mundo([{ s: 0, emoji: '❌' }, { s: 59, emoji: '👍' }]); chk(lee(r) === '✅@119' && !r.avisos.length, 'X por error corregida a los 59 s: ni ❌ ni aviso', lee(r));
  r = mundo([{ s: 0, emoji: '👍' }, { s: 300, emoji: '❌' }]); chk(lee(r) === '✅@60,❌@360' && r.avisos.length === 1, 'después del minuto: cambia la marca del cliente', lee(r));
  r = mundo([{ s: 0, emoji: '❌' }, { s: 300, emoji: '✅' }, { s: 600, emoji: '❌' }]); chk(lee(r) === '❌@60,✅@360,❌@660' && r.avisos.length === 1, 'X, bien, X otra vez, sin nada sumado: el aviso sale UNA sola vez', [lee(r), r.avisos.length]);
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
