// Prueba de las TRANSFERENCIAS DEL DETAL QUE SALEN POR UN GRUPO DEL MAYOR (30/12): corre los workflows construidos de punta a punta con un
// n8n de mentira (nada sale a WhatsApp, Redis ni Supabase). Reglas en detal_por_mayor_jk.js.
// Correr con:  node test_detal_por_mayor.mjs        (con --ver muestra los mensajes)
import { readFileSync } from 'fs';
const leer = f => JSON.parse(readFileSync(f, 'utf8').replace(/^\uFEFF/, ''));
const PUB = leer('workflow_operacion_publicar.json'), OPE = leer('workflow_operadoras.json'), NOCHE = leer('workflow_liberar_noche.json'), BOT = leer('workflow_bot_whatsapp_v12.json');
const VER = process.argv.includes('--ver');
let fallos = 0;
const chk = (ok, que, det) => { if (!ok) fallos++; console.log('  ' + (ok ? 'OK    ' : 'FALLO ') + que + (ok ? '' : '  -> ' + JSON.stringify(det))); };

const TRANSF = '593961230380-1601657528@g.us', COL = '111@g.us', ZEL = '222@g.us', CLI = '593900000000@s.whatsapp.net';
const GRUPOS = [{ nombre: 'COLOMBIA', grupo_jid: COL, tipo: 'destino', activo: true }, { nombre: 'ZELLE', grupo_jid: ZEL, tipo: 'destino', activo: true }];
const TASAS = [
  { id: 1, nombre: 'Ecuador', codigo: 'EC', tasaProveedorEnvio: 1, margenEnvio: 0, tasaProveedorRecibo: 1, margenRecibo: 0 },
  { id: 2, nombre: 'Colombia', codigo: 'COP', tasaProveedorEnvio: 4000, margenEnvio: 5, tasaProveedorRecibo: 4000, margenRecibo: 5 },
  { id: 9, nombre: 'ZELLE', codigo: 'USD', tasaProveedorEnvio: 1, margenEnvio: 4, tasaProveedorRecibo: 1, margenRecibo: 4 }];

// ---------- el n8n de mentira ----------
let redis, mandados, filas, leido, n, fallaEnvioA;
const limpiar = () => { redis = {}; mandados = []; filas = []; leido = {}; n = 0; fallaEnvioA = ''; };
function correr(wf, entrada, inicio){
  const nodo = Object.fromEntries(wf.nodes.map(x => [x.name, x])), corridas = {}, estatica = { global: {} };
  const $de = actual => nombre => {
    if (!nodo[nombre]) throw new Error('no existe el nodo ' + nombre);
    const r = corridas[nombre];
    if (!r) throw new Error('el nodo ' + nombre + ' no ha corrido');
    const ult = r[r.length - 1];
    return { all: (s, v) => v === undefined ? ult : r[v], first: () => ult[0], isExecuted: true,
      get item(){ let q = [actual]; for (let i = 0; i < 60 && q.length; i++){ const x = q.find(y => y && y.de === nombre); if (x) return x; q = q.map(y => y && y.padre).filter(Boolean); } throw new Error('sin rastro hasta ' + nombre); } };
  };
  const evaluar = (v, it, i) => {
    if (typeof v !== 'string' || v[0] !== '=') return v;
    const s = v.slice(1), correE = e => new Function('$', '$json', '$itemIndex', '$now', 'return (' + e + ')')($de(it), it.json, i, { toISO: () => new Date().toISOString() });
    const solo = s.match(/^\{\{([\s\S]*)\}\}$/);
    if (solo && s.indexOf('{{', 2) === -1) return correE(solo[1]);
    return s.replace(/\{\{([\s\S]*?)\}\}/g, (t, e) => String(correE(e)));
  };
  const cond = (p, it, i) => {
    const c = p.conditions;
    if (c.boolean) return c.boolean.every(b => evaluar(b.value1, it, i) === evaluar(b.value2, it, i));
    return c.conditions.every(q => { const a = evaluar(q.leftValue, it, i); return q.operator.operation === 'notEmpty' ? String(a ?? '') !== '' : q.operator.type === 'boolean' ? a === true : String(a) === String(q.rightValue); });
  };
  const http = (nd, it, i) => {
    let b; try { b = JSON.parse(typeof (b = evaluar(nd.parameters.jsonBody, it, i)) === 'string' ? b : JSON.stringify(b)); } catch(e){ return { error: String(e) }; }
    const url = evaluar(nd.parameters.url, it, i);
    if (url.includes('getBase64')) return { base64: 'B64-' + b.message.key.id, mimetype: 'image/jpeg' };
    if (b.number === fallaEnvioA) return { error: 'se cayó' };
    const id = 'M' + (++n);
    mandados.push({ id, a: b.number, texto: b.text ?? b.caption ?? '', foto: b.media || '', sticker: !!b.sticker, cita: b.quoted ? b.quoted.key.id : '' });
    return { key: { id } };
  };
  const pasar = (nd, ent) => {
    const t = nd.type, p = nd.parameters, uno = f => [ent.map((it, i) => ({ json: f(it, i), padre: it, binary: it.binary }))];
    if (/Trigger$/.test(t)) return [ent];
    if (t.endsWith('.code')){
      const $input = { all: () => ent, first: () => ent[0] };
      const r = new Function('$', '$input', '$json', '$getWorkflowStaticData', '$runIndex', p.jsCode)($de(ent[0]), $input, (ent[0] || {}).json, () => estatica.global, (corridas[nd.name] || []).length) || [];
      return [r.map((x, i) => ({ json: x.json, binary: x.binary, padre: ent[x.pairedItem ? x.pairedItem.item : (r.length === ent.length ? i : 0)] }))];
    }
    if (t.endsWith('.httpRequest')) return uno((it, i) => http(nd, it, i));
    if (t.endsWith('.redis')) return uno((it, i) => {
      const k = evaluar(p.key, it, i);
      if (p.operation === 'get') return { [p.propertyName]: redis[k] ?? null };
      if (p.operation === 'set'){ redis[k] = String(evaluar(p.value, it, i)); return it.json; }
      if (p.operation === 'delete'){ delete redis[k]; return it.json; }
      throw new Error('redis ' + p.operation);
    });
    if (t.endsWith('.supabase')){
      if (p.tableId === 'grupos_mayor') return [GRUPOS.map(json => ({ json, padre: ent[0] }))];
      if (p.operation === 'create') return uno(it => { const r = Object.assign({ id: filas.length + 1, creado: new Date().toISOString() }, JSON.parse(JSON.stringify(it.json))); filas.push(r); return r; });
      const f = evaluar(p.filterString, ent[0], 0), id = (f.match(/(?:^|&)id=eq\.(\d+)/) || [])[1], msg = (f.match(/id_msgs_grupo=cs\.\["([^"]+)"/) || [])[1], cap = (f.match(/id_msg_captura=eq\.([^&]+)/) || [])[1], est = (f.match(/estado=(?:eq\.|in\.\()([^&)]+)/) || [])[1], cta = (f.match(/cuentas=cs\.\[\{"id":"([^"]+)"/) || [])[1];
      const son = filas.filter(r => (!id || r.id === Number(id)) && (!msg || r.id_msgs_grupo.includes(msg)) && (!cap || r.id_msg_captura === cap) && (!cta || r.cuentas[0].id === cta) && (!est || est.split(',').includes(r.estado)));
      if (p.operation === 'update'){ son.forEach(r => Object.assign(r, p.fieldsUi ? { estado: 'enviada' } : Object.fromEntries(Object.entries(ent[0].json).filter(([k]) => k !== 'filaId')))); }
      return [son.map(json => ({ json, padre: ent[0] }))];
    }
    if (t.endsWith('.if')){ const s = [[], []]; ent.forEach((it, i) => s[cond(p, it, i) ? 0 : 1].push({ json: it.json, binary: it.binary, padre: it })); return s; }
    if (t.endsWith('.switch')) return p.rules.values.map(r => ent.filter((it, i) => cond(r, it, i)).map(it => ({ json: it.json, padre: it })));
    if (t.endsWith('.openAi')) return uno(() => ({ content: JSON.stringify(leido) }));
    if (t.endsWith('.splitInBatches')){ const cola = nd._cola || (nd._cola = ent.slice()); const x = cola.shift(); if (!x){ delete nd._cola; return [[], []]; } return [[], [{ json: x.json, padre: x }]]; }
    if (/\.(wait|evolutionApi)$/.test(t)) return uno(it => it.json);
    throw new Error('tipo sin imitar: ' + t + ' (' + nd.name + ')');
  };
  const seguir = (nombre, ent) => {
    const nd = nodo[nombre];
    let sal;
    try { sal = pasar(nd, nd.executeOnce ? ent.slice(0, 1) : ent); }
    catch(e){ if (!nd.onError) throw new Error(nombre + ': ' + e.message); sal = [[{ json: { error: e.message }, padre: ent[0] }]]; }
    if (nd.alwaysOutputData && sal.every(s => !s.length)) sal[0] = [{ json: {}, padre: ent[0] }];
    sal.forEach(s => s.forEach(it => { it.de = nombre; }));
    (corridas[nombre] = corridas[nombre] || []).push(sal.find(s => s.length) || []);
    const con = (wf.connections[nombre] || { main: [] }).main;
    sal.forEach((s, k) => { if (s.length) for (const c of (con[k] || []).slice().sort((a, b) => nodo[a.node].position[1] - nodo[b.node].position[1])) seguir(c.node, s); });
  };
  seguir(inicio || 'Cuando lo Llama el Bot', [{ json: entrada }]);
}
// "Solo Estos Numeros" del bot principal: a donde manda lo que pasa en un grupo
function delBot({ jid, foto, texto, cita, id, fromMe, quien }){
  const cod = BOT.nodes.find(x => x.name === 'Solo Estos Numeros').parameters.jsCode;
  const data = { key: { remoteJid: jid, fromMe: !!fromMe, id, participant: quien || 'op1@lid' }, message: foto ? { imageMessage: {} } : { conversation: texto }, messageTimestamp: Math.floor(Date.now() / 1000) };
  if (cita) data.contextInfo = { stanzaId: cita };
  const items = [{ json: { body: { data } } }];
  const $ = x => { const a = x === 'Grupos Mayor' ? GRUPOS.map(json => ({ json })) : x === 'Redis Leer Publicacion Detal' ? [{ json: { pubDetal: redis['grupoMsg:' + cita] || '' } }] : x === 'Webhook Evolution API' ? items : [{ json: {} }]; return { all: () => a, first: () => a[0], item: a[0] }; };
  return new Function('$', '$input', '$json', '$getWorkflowStaticData', cod)($, { all: () => items, first: () => items[0] }, items[0].json, () => ({})).map(x => x.json);
}
// Lo que hace la operadora (y lo que el webhook devuelve de los captures que manda el propio bot) entra por el bot principal.
function operadora(o){
  const desde = mandados.length;
  for (const j of delBot(o)) if (['entregar', 'recordarFoto', 'verificar'].includes(j.accionPausa)) correr(OPE, j);
  const nuevos = mandados.slice(desde);
  for (const m of nuevos.filter(x => x.foto && x.a.endsWith('@g.us'))){
    const antes = mandados.length;
    for (const j of delBot({ jid: m.a, foto: true, cita: m.cita, id: '3EB0' + m.id, fromMe: true })) if (j.accionPausa === 'entregar') correr(OPE, j);
    chk(mandados.length === antes, 'el bot no se contesta a sí mismo por el capture que devolvió', mandados.slice(antes));
  }
  return nuevos;
}
const ver = (t, l) => { if (VER){ console.log('\n──── ' + t); const nom = { [TRANSF]: 'TRANSFERIR Y DEPO JK', [COL]: 'COLOMBIA', [ZEL]: 'ZELLE', [CLI]: 'CLIENTE' }; for (const m of l) console.log('[' + (nom[m.a] || m.a) + '] ' + (m.sticker ? '(sticker)' : (m.foto ? '(foto) ' : '')) + (m.cita ? '(citando ' + m.cita + ') ' : '') + '\n' + String(m.texto).replace(/^/gm, '   | ')); console.log(''); } };
const CTA_COL = 'Nequi 3000000000\nLuz Prueba', CTA_VE = 'Banesco 01340000000000000001\nJose Prueba\n$20', CTA_ZEL = 'Zelle prueba@correo.com\nLuz Prueba';
const pedido = (cuentas, monto) => ({ modoPublicar: 'aprobar', jid: CLI, numero: '593900000000', nombre: 'Ana', nombreMostrar: 'Ana Pérez', idImagen: 'CAP1', idCuenta: 'C0', montoComprobante: monto, modoTarifa: 'detal', comisionVip: 0, monedaDeposito: 'USD', paises: TASAS,
  mensajes: [], mensajesAprobar: cuentas.map((texto, i) => ({ id: 'C' + i, texto })), registro: { capturas: [{ id: 'CAP1', monto, moneda: 'USD', banco: 'Pichincha' }], cuentas: [] } });
const a = (l, g) => l.filter(m => m.a === g);

console.log('\n1) Una cuenta de Colombia');
limpiar(); correr(PUB, pedido([CTA_COL], 50)); ver('Llega el pedido', mandados);
const [dep, copia] = a(mandados, TRANSF).filter(m => !m.sticker), [datos] = a(mandados, COL);
chk(dep.foto && dep.texto === 'Cliente: Ana Pérez\n🇨🇴 Colombia · sale por el Mayor', 'la foto del depósito dice por dónde sale', dep);
chk(datos && datos.texto.startsWith('🟡 BS NUEVO · DETAL (NO ANOTAR EN MAYOR)\nCliente: Ana Pérez\n\n' + CTA_COL + '\n50$\n') && /pesos$/.test(datos.texto), 'al grupo COLOMBIA van los datos con su letrero', datos);
chk(copia && copia.texto === '🟡 SALE POR MAYOR · COLOMBIA (no transferir aquí)\nAna Pérez - $50\n\n' + CTA_COL, 'en transferir queda la copia', copia);
chk(a(mandados, COL).length === 1 && a(mandados, TRANSF).length === 2, 'no sale nada de más', mandados);
const vP = JSON.parse(redis['grupoMsg:' + datos.id]), vC = JSON.parse(redis['grupoMsg:' + copia.id]);
chk(vP.copia === copia.id && vC.publicacion === datos.id && vC.constancia && vP.jid === CLI && vC.jid === CLI, 'los dos mensajes quedan enlazados con el cliente', [vP, vC]);
chk(filas.length === 1 && filas[0].id_msgs_grupo[0] === datos.id && filas[0].cuentas[0].grupo === COL, 'la fila de Supabase es la del grupo del país', filas);
const guardaR = () => JSON.stringify([redis, filas, n]), traeR = s => { [redis, filas, n] = JSON.parse(s); mandados = []; };
const listo = guardaR();

console.log('\n2) Responden con el capture');
leido = { es_comprobante: true, cuenta_destino: '3000000000', titular_destino: 'Luz Prueba' };
const bien = (l, idFoto) => {
  const c = a(l, CLI).filter(m => m.foto), t = a(l, TRANSF), p = a(l, COL);
  chk(c.length === 1 && c[0].foto === 'B64-' + idFoto && c[0].cita === 'C0', 'el capture le llega al cliente, una vez', c);
  chk(p.length === 1 && p[0].texto === 'Enviado al cliente BS NUEVO' && p[0].cita === idFoto, 'en COLOMBIA se cita el capture', p);
  chk(t.length === 2 && t[0].foto === 'B64-' + idFoto && t[0].cita === copia.id && t[1].texto === 'Enviado al cliente Ana Pérez' && t[1].cita === t[0].id, 'en transferir: el capture citando la copia, y luego citando esa foto', t);
  chk(filas[0].estado === 'enviada', 'la fila queda enviada', filas[0].estado);
};
let r = operadora({ jid: COL, foto: true, cita: datos.id, id: 'FOTO1' }); ver('Responden los datos con el capture', r); bien(r, 'FOTO1');
r = operadora({ jid: COL, foto: true, cita: datos.id, id: 'FOTO1b' });
chk(r.length === 1 && /ya se le envio/.test(r[0].texto), 'si lo mandan otra vez, solo avisa', r);
r = operadora({ jid: TRANSF, foto: true, cita: copia.id, id: 'FOTO1c' });
chk(r.length === 1 && /ya se le envio/.test(r[0].texto) && r[0].cita === copia.id, 'y si lo mandan en la copia, tampoco sale dos veces', r);

console.log('\n3) Foto y después un punto citando los datos');
traeR(listo); r = [];
for (const j of delBot({ jid: COL, foto: true, id: 'FOTO2' })) if (j.accionPausa === 'recordarFoto') redis[j.claveFoto] = j.idFoto;
r = operadora({ jid: COL, texto: '.', cita: datos.id, id: 'P1' }); bien(r, 'FOTO2');

console.log('\n4) El capture lo ponen en la copia de transferir');
traeR(listo); r = operadora({ jid: TRANSF, foto: true, cita: copia.id, id: 'FOTO3' });
chk(a(r, CLI).filter(m => m.foto).length === 1 && a(r, TRANSF).length === 1 && a(r, TRANSF)[0].texto === 'Enviado al cliente Ana Pérez' && a(r, TRANSF)[0].cita === 'FOTO3', 'le llega al cliente y se confirma ahí', r);
chk(a(r, COL).length === 2 && a(r, COL)[0].cita === datos.id && a(r, COL)[1].texto === 'Enviado al cliente BS NUEVO', 'y el grupo del país se entera', a(r, COL));

console.log('\n5) Capture sin citar');
traeR(listo); r = operadora({ jid: COL, foto: true, id: 'FOTO4' }); ver('Capture sin citar', r);
chk(r.length === 1 && r[0].a === COL && r[0].cita === 'FOTO4' && /^⚠️ Este capture parece/.test(r[0].texto), 'pide que lo citen y no entrega nada', r);
chk(delBot({ jid: COL, foto: true, id: 'FOTO4' })[0].accionPausa === 'mayor', 'la foto sigue yendo al mayor');
leido = { es_comprobante: true, cuenta_destino: '3119999999', titular_destino: 'Pedro Otro' };
chk(operadora({ jid: COL, foto: true, id: 'FOTO5' }).length === 0, 'el capture de una transferencia del Mayor no recibe nada');
leido = {}; chk(operadora({ jid: COL, foto: true, id: 'FOTO6' }).length === 0, 'si no se puede leer, no dice nada');
leido = { es_comprobante: true, cuenta_destino: '3000000000' }; chk(operadora({ jid: ZEL, foto: true, id: 'FOTO7' }).length === 0, 'en el grupo de otro país no dice nada');
redis['fotoEntregada:FOTO8'] = '1'; chk(operadora({ jid: COL, foto: true, id: 'FOTO8' }).length === 0, 'si ya la citaron con el punto, no dice nada');
chk(operadora({ jid: COL, foto: true, cita: 'MSG-MAYOR', id: 'FOTO9' }).length === 0, 'una respuesta a un pedido del Mayor no la toca');
leido = { es_comprobante: true, cuenta_destino: '3119999999', titular_destino: 'Pedro Otro' };
r = operadora({ jid: COL, foto: true, cita: datos.id, id: 'FOTO10' });
chk(r.length === 1 && /NO cuadra/.test(r[0].texto), 'un capture de otra cuenta no se entrega', r);
r = operadora({ jid: COL, texto: 'forzar', cita: r[0].id, id: 'P2' }); 
chk(a(r, CLI).filter(m => m.foto).length === 1 && a(r, TRANSF).length === 2 && a(r, TRANSF)[0].cita === copia.id, 'con "forzar" sale completo, también en transferir', r);

console.log('\n6) Zelle, Venezuela y casos mezclados');
limpiar(); correr(PUB, pedido([CTA_ZEL], 50)); ver('Zelle', mandados);
chk(a(mandados, ZEL).length === 1 && /Depositó: 50\$\nSe entrega: [\d.]+\$$/.test(a(mandados, ZEL)[0].texto) && /🇺🇸 Zelle · sale por el Mayor/.test(a(mandados, TRANSF)[0].texto), 'Zelle va a su grupo con lo que depositó y lo que se entrega', mandados);
limpiar(); correr(PUB, pedido([CTA_ZEL + '\n$45'], 50)); chk(!a(mandados, ZEL).length, 'Zelle con un monto que no es el depositado: a transferir, sin adivinar', mandados);
limpiar(); correr(PUB, pedido([CTA_VE], 20));
chk(mandados.filter(m => !m.sticker).map(m => m.texto).join('|') === 'Cliente: Ana Pérez|Ana Pérez - $20\n\n' + CTA_VE, 'Venezuela sale igual que siempre', mandados);
{ const v = mandados.find(m => /Banesco/.test(m.texto)); leido = { es_comprobante: true, cuenta_destino: '01340000000000000001' }; r = operadora({ jid: TRANSF, foto: true, cita: v.id, id: 'FV' });
  chk(a(r, TRANSF).length === 1 && a(r, TRANSF)[0].texto === 'Enviado a Ana Pérez OK' && a(r, TRANSF)[0].cita === v.id, 'y se confirma igual que siempre', r); }
limpiar(); correr(PUB, pedido([CTA_COL + '\n$30', CTA_VE], 50));
chk(a(mandados, COL).length === 1 && a(mandados, TRANSF).length === 3 && filas.length === 2 && filas[0].cuentas[0].grupo === COL && !filas[1].cuentas[0].grupo, 'una de Colombia y una de Venezuela: cada una por lo suyo', mandados);
{ const ca = a(mandados, TRANSF).find(m => /SALE POR/.test(m.texto)); chk(JSON.parse(redis['grupoMsg:' + ca.id]).idCuenta === 'C0', 'la copia queda con su cuenta', redis); }
limpiar(); fallaEnvioA = COL; correr(PUB, pedido([CTA_COL], 50));
chk(/^⚠️ No pude confirmar que esta cuenta salió en el grupo COLOMBIA/.test(a(mandados, TRANSF)[1].texto), 'si no sale en el grupo del país, se avisa en transferir', mandados);
limpiar(); correr(PUB, Object.assign(pedido([CTA_COL], 50), { efectivoPersona: 'Luis' }));
chk(a(mandados, TRANSF).filter(m => m.foto).length === 0 && a(mandados, COL).length === 1 && a(mandados, TRANSF).length === 2, 'efectivo confirmado: sin foto, con los datos y la copia', mandados);

console.log('\n7) Datos corregidos y cuenta borrada');
const corregida = { modoPublicar: 'correccion', jid: CLI, nombre: 'Ana Pérez', publicacion: datos.id, idCaptura: 'CAP1', idCuenta: 'C9', datos: 'Nequi 3110000000\nLuz Prueba', grupo: COL, monto: 50, fila: 1,
  texto: '✏️ DATOS CORREGIDOS por el cliente: paga a ESTA, la cuenta anterior NO va\nAna Pérez - $50\n\nNequi 3110000000\nLuz Prueba', pais: 'Colombia', grupoPais: 'COLOMBIA', cola: '\n50$\n190.000 pesos', textoPais: 'ANA\n\nx' };
traeR(listo); correr(PUB, corregida); ver('Datos corregidos', mandados);
chk(a(mandados, COL).length === 1 && /DATOS CORREGIDOS/.test(a(mandados, COL)[0].texto) && /BS NUEVO/.test(a(mandados, COL)[0].texto) && /190\.000 pesos$/.test(a(mandados, COL)[0].texto), 'salen en el grupo del país, con sus montos', mandados);
chk(a(mandados, TRANSF).length === 1 && /DATOS CORREGIDOS[^\n]*\n🟡 SALE POR MAYOR · COLOMBIA/.test(a(mandados, TRANSF)[0].texto), 'y en la copia de transferir', mandados);
{ const nueva = a(mandados, COL)[0], cop = a(mandados, TRANSF)[0]; leido = { es_comprobante: true, cuenta_destino: '3110000000' }; r = operadora({ jid: COL, foto: true, cita: nueva.id, id: 'FC' });
  chk(a(r, TRANSF).length === 2 && a(r, TRANSF)[0].cita === cop.id && filas[0].estado === 'enviada', 'el capture vuelve citando la copia corregida', r);
  r = operadora({ jid: COL, foto: true, cita: datos.id, id: 'FC2' }); chk(r.length === 1 && /ya se le envio/.test(r[0].texto), 'y citar los datos viejos no lo manda otra vez', r); }
traeR(listo); correr(PUB, Object.assign({}, corregida, { grupo: TRANSF, pais: '', grupoPais: '', cola: '' }));
chk(mandados.length === 1 && mandados[0].a === TRANSF && mandados[0].texto === corregida.texto, 'una corrección de transferir sale igual que siempre', mandados);
traeR(listo); correr(OPE, { accionPausa: 'borrado', jid: CLI, idBorrado: 'C0' }); ver('El cliente borra la cuenta', mandados);
{ const av = mandados.filter(m => /no pagar todavía/.test(m.texto)); chk(av.length === 2 && av[0].a === COL && av[0].cita === datos.id && av[1].a === TRANSF && av[1].cita === copia.id, 'el "no pagar todavía" sale en los dos', mandados); }
traeR(listo); operadora({ jid: TRANSF, texto: 'verificar datos', cita: copia.id, id: 'V1' });
{ const j = delBot({ jid: TRANSF, texto: 'verificar datos', cita: copia.id, id: 'V1' }); if (j[0]) { j[0].citadoTexto = copia.texto; correr(OPE, j[0]); } else correr(OPE, { accionPausa: 'verificar', stanzaId: copia.id, claveGrupoMsg: 'grupoMsg:' + copia.id, nota: 'verificar datos', citadoTexto: copia.texto, idNota: 'V1', jidGrupo: TRANSF });
  const op = JSON.parse(redis['op:' + CLI] || '{}').corregir || {}; chk(op.grupo === COL && op.publicacion === datos.id && op.datos === CTA_COL, '"verificar" en la copia: la corrección irá al grupo del país', op); }

console.log('\n8) Lo que llegó de noche');
limpiar();
filas = [{ id: 1, estado: 'en_espera', creado: '2026-12-30T03:00:00Z', whatsapp: '593900000000', nombre_cliente: 'Ana Pérez', id_msg_captura: 'CAP1', capturas: [{ id: 'CAP1' }], id_msgs_grupo: [], cuentas: [{ id: 'C0', texto: CTA_COL, monto: 50, pais: 'Colombia', grupoPais: 'COLOMBIA', textoPais: 'ANA PÉREZ\n\n' + CTA_COL + '\n50$\n190.000 pesos' }] },
  { id: 2, estado: 'en_espera', creado: '2026-12-30T04:00:00Z', whatsapp: '593900000001', nombre_cliente: 'Beto', id_msg_captura: 'CAP2', capturas: [{ id: 'CAP2' }], id_msgs_grupo: [], cuentas: [{ id: 'D0', texto: CTA_VE, monto: 20 }] }];
correr(NOCHE, {}, 'Leer Grupos de Pais'); ver('Al abrir', mandados);
{ const p = a(mandados, COL), t = a(mandados, TRANSF).filter(m => !m.sticker);
  chk(p.length === 1 && p[0].texto === '🟡 BS NUEVO · DETAL (NO ANOTAR EN MAYOR)\nCliente: Ana Pérez\n\n' + CTA_COL + '\n50$\n190.000 pesos', 'al grupo del país, con su letrero', p);
  chk(t.length === 4 && /sale por el Mayor$/.test(t[0].texto) && /^🟡 SALE POR MAYOR/.test(t[1].texto) && t[2].texto === 'Cliente: Beto' && /^Beto - \$20/.test(t[3].texto), 'en transferir, cada pedido en su orden', t);
  chk(JSON.parse(redis['grupoMsg:' + p[0].id]).copia === t[1].id && filas.every(f => f.estado === 'en_proceso'), 'enlazados y en proceso', filas); }

console.log(fallos ? '\nFALLARON ' + fallos : '\nTODO OK');
process.exit(fallos ? 1 : 0);
