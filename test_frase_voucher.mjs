// 29/12 (pedido de Kelvin): la frase obligatoria "Contactanos al 0961230380" en los depositos a cuentas de Ecuador (detal). Papel sin la frase:
// se frena hasta que mande la foto escrita; transferencia sin la frase: pasa con un aviso. Datos INVENTADOS. Correr con:  node test_frase_voucher.mjs
import { readFileSync } from 'fs';
const lee = f => JSON.parse(readFileSync(f, 'utf8').replace(/^\uFEFF/, ''));
const ia = lee('workflow_ia_atencion.json'), med = lee('workflow_media.json'), vig = lee('workflow_vigilar_monto.json');
const pub = lee('workflow_operacion_publicar.json'), noche = lee('workflow_liberar_noche.json');
const cod = (w, n) => w.nodes.find(x => x.name === n).parameters.jsCode;
let f = 0; const chk = (c, t, d = '') => { if (!c) f++; console.log('  ' + (c ? 'OK   ' : 'FALLO') + ' ' + t + (c ? '' : ' -> ' + d)); };

// ---- lo que dice la foto (como lo contesta la IA) ----
const foto = (o = {}, pie = '', huella = 1) => new Function('$', cod(med, 'Texto de Imagen'))(n => n === 'Leer Imagen'
  ? { item: { json: { content: JSON.stringify({ tipo: 'comprobante', resumen: `Monto: ${o.monto || '$20.00'}, Moneda: ${o.moneda || 'USD'}, Banco: ${o.banco || 'Banco Pichincha'}, Fecha: 20 nov, Referencia: ${o.ref || '77770001'}, Remitente: Ana Prueba`,
      papel: 'si', motivo: 'no aparece', escrito: '', legible: 'si', ...o }) } } }
  : { first: () => ({ json: { body: { data: { key: { id: 'X' }, message: { imageMessage: { fileSha256: Buffer.alloc(32, huella).toString('base64'), caption: pie } } } } } }) })[0].json.texto;
console.log('=== lo que dice la foto ===');
const marca = o => (foto(o).match(/, Voucher: .*?(?= Huella)/) || [''])[0];
chk(marca({}) === ', Voucher: papel, Frase: no', 'papel sin nada escrito', marca({}));
for (const t of ['Contactanos al 0961230380', 'Contáctame al 0961230380', 'CONTACTAME AL 0961230380', 'contactarnos al 096 123 0380', 'Cotnos 0961230380']) chk(marca({ escrito: t }) === ', Voucher: papel, Frase: si', 'escrito "' + t + '"', marca({ escrito: t }));
chk(marca({ escrito: 'Contact center 1800123456' }) === ', Voucher: papel, Frase: no', 'un telefono del banco no es la frase');
chk(marca({ legible: 'no' }) === ', Voucher: papel, Frase: dudosa', 'papel borroso: dudosa');
chk(marca({ papel: 'no', motivo: 'Contactanos al 0961230380' }) === ', Voucher: app, Frase: si', 'app con la frase');
chk(marca({ papel: 'no', motivo: 'TRANSFERENCIA INTERNA' }) === ', Voucher: app, Frase: no', 'app con otro motivo');
chk(marca({ papel: 'no' }) === ', Voucher: app, Frase: no se ve', 'app que no muestra el motivo');
chk(marca({ papel: '' }) === '' && !/\d{9}/.test(foto({ escrito: 'Contactanos al 0961230380' }).split('Huella')[0].replace('77770001', '')), 'sin el dato no hay marca, y el numero de la frase no se cuela');

// ---- el bot ----
const ABIERTO = Date.parse('2026-11-20T19:00:00Z'), CERRADO = Date.parse('2026-11-21T04:00:00Z');
const revisar = (textos, op, { ahora = ABIERTO, filas = [], modo = 'detal', id = 'M' } = {}) => {
  const real = Date.now; Date.now = () => ahora;
  try {
    const mensajes = textos.map((texto, i) => ({ id: id + i, texto }));
    const $ = n => {
      if (n === 'Code in JavaScript') return { first: () => ({ json: { cuentas: [{ Pais: 'Ecuador', Datos: '2200000001' }], modo, sessionId: 'x' } }) };
      if (n === 'Cuando lo Llama el Bot') return { first: () => ({ json: { mensajes } }) };
      if (n === 'Redis Leer Operacion') return { first: () => ({ json: { operacion: op || null } }) };
      if (n === 'Consultar Operaciones WhatsApp') return { all: () => filas.map(json => ({ json })), first: () => ({ json: filas[0] || {} }) };
      throw new Error('nodo inesperado: ' + n);
    };
    return new Function('$', cod(ia, 'Revisar Operacion'))($)[0].json;
  } finally { Date.now = real; }
};
const sigue = (r, textos, o = {}) => revisar(textos, r.operacionNueva, { ahora: ABIERTO + 5 * 60000, id: 'N', ...o });
const fin = (output, ro) => new Function('$input', '$', cod(ia, 'Respuesta Final'))({ first: () => ({ json: { output, recalcular: false } }) }, () => ({ first: () => ({ json: ro }) }))[0].json;
const CTA = 'Pago movil\n0102\n04120000000\nV 11111111\nAna Prueba', LISTO = 'Listo, recibido! Procesamos tu remesa enseguida ✅', FRASE = 'Contactanos al 0961230380';
const CON = foto({ escrito: 'Contáctame al 0961230380' }, '', 2);

console.log('=== el papel sin la frase se frena ===');
const a = revisar([foto(), CTA]);
chk(a.estadoOperacion === 'falta_frase' && !a.textoAprobar && !a.registro && a.pideFrase && a.fraseNota.includes(FRASE), 'papel sin la frase + cuenta: NO pasa y se la pide', a.estadoOperacion + a.notaIA);
chk(a.vigilarMonto && a.vigilarMonto.modo === 'frase' && a.vigilarMonto.deposito === 20, 'y se vigila', JSON.stringify(a.vigilarMonto));
chk(fin(LISTO, a).output === a.fraseNota, 'si la IA dice "Listo, recibido!", sale la frase', fin(LISTO, a).output);
chk(fin('Escribe la frase en el voucher porfa', a).output === a.fraseNota && fin(a.fraseNota, a).output === a.fraseNota, 'si la IA la cambia, va tal cual');
const b = sigue(a, [CON]);
chk(b.estadoOperacion === 'completo' && b.registro.capturas.length === 1 && b.idImagen === 'N0' && !JSON.parse(b.operacionNueva).faltaFrase, 'manda la foto escrita: pasa, un solo deposito, con la foto NUEVA', b.estadoOperacion + JSON.stringify(b.registro));
chk(b.registro.capturas[0].monto === 20 && !b.avisoFrase && b.notaIA.includes(LISTO), '"Listo, recibido!" y sin avisos', b.notaIA);
chk(sigue(a, [foto({ escrito: FRASE, ref: '77770091' }, '', 3)]).registro?.capturas.length === 1, 'aunque se lea distinto un numero de la referencia');
const otroNum = sigue(a, [foto({ escrito: FRASE, ref: '9318' }, '', 3)]);
chk(otroNum.estadoOperacion === 'completo' && otroNum.registro.capturas.length === 1, 'aunque se lea otro numero del papel (control en vez de documento)', otroNum.estadoOperacion);
const vacia2 = sigue(a, [foto({ ref: '9318' }, '', 3)]);
chk(vacia2.estadoOperacion === 'falta_frase' && JSON.parse(vacia2.operacionNueva).capturas.length === 1, 'otra foto vacia con otro numero no se cuenta como otro deposito', vacia2.operacionNueva);
const dosV = revisar([foto({ ref: '11110001' }, '', 5), foto({ ref: '88889999' }, '', 6), CTA]), dosV1 = sigue(dosV, [foto({ escrito: FRASE, ref: '88889999' }, '', 7)]), dosV2 = sigue(dosV1, [foto({ escrito: FRASE, ref: '11110001' }, '', 8)]);
chk(dosV1.estadoOperacion === 'falta_frase' && dosV2.estadoOperacion === 'completo' && dosV2.registro.capturas.length === 2, 'dos depositos del mismo monto: hacen falta las dos fotos escritas', dosV1.estadoOperacion + dosV2.estadoOperacion);
const dist = sigue(a, [foto({ escrito: FRASE, ref: '12345678', monto: '$50.00' }, '', 3)]);
chk(dist.estadoOperacion === 'falta_frase' && JSON.parse(dist.operacionNueva).capturas.length === 2, 'otro deposito (otro monto) no reemplaza al que falta', dist.estadoOperacion);
const c = sigue(a, [foto({}, '', 4)]);
chk(c.estadoOperacion === 'falta_frase' && /todavía no veo la frase/.test(c.fraseNota) && !c.vigilarMonto, 'otra foto igual de vacia: se lo dice, sin vigilar dos veces', c.notaIA);
const d = sigue(a, ['ya la escribo']);
chk(d.estadoOperacion === 'falta_frase' && !d.pideFrase && /recuerdale corto/.test(d.notaIA) && /asesor lo revisa/.test(d.notaIA) && fin(LISTO, d).output.includes(FRASE), 'si escribe otra cosa: se le recuerda', d.notaIA);
chk(sigue(d, [CON]).estadoOperacion === 'completo', 'y al final la manda: pasa');
const e = sigue(a, [foto({ legible: 'no' }, '', 5)]);
chk(e.estadoOperacion === 'completo', 'foto nueva borrosa: pasa (con nota en el grupo)', e.estadoOperacion);
const t = revisar([foto(), CTA, 'a cuanto esta la taza']);
chk(t.estadoOperacion === 'falta_frase' && /Contesta PRIMERO eso/.test(t.notaIA) && fin('Por $20 llegan 100.00 VES', t).output.endsWith(t.fraseNota), 'si ademas pregunta la tasa, se contestan las dos', t.notaIA);

console.log('=== primero la foto y despues la cuenta ===');
const l1 = revisar([foto()]);
chk(l1.estadoOperacion === 'falta_cuenta' && l1.pideFrase && l1.fraseNota.includes(FRASE) && /cuenta destino/.test(l1.fraseNota) && l1.vigilarMonto?.modo === 'frase', 'pide la frase y la cuenta de una vez', l1.notaIA);
const l2 = sigue(l1, [CTA]);
chk(l2.estadoOperacion === 'falta_frase' && /Ya tengo la cuenta/.test(l2.fraseNota) && !l2.vigilarMonto, 'manda la cuenta: solo falta la frase', l2.notaIA);
const l3 = sigue(l2, [CON]);
chk(l3.estadoOperacion === 'completo' && l3.registro.capturas.length === 1 && l3.registro.cuentas.length === 1, 'manda la foto escrita: pasa', l3.estadoOperacion);
chk(sigue(l1, [CON, CTA]).estadoOperacion === 'completo', 'las dos juntas: pasa');

console.log('=== lo que NO se frena ===');
const pasa = (x, y, o) => { const r = revisar([x, CTA], null, o); chk(r.estadoOperacion === 'completo', y, r.estadoOperacion); return r; };
chk(!pasa(CON, 'papel con la frase').avisoFrase, 'y sin aviso');
chk(!pasa(foto({ legible: 'no' }), 'papel borroso').avisoFrase, 'y no se acusa al cliente');
pasa(foto({ banco: 'Banesco', moneda: 'VES', monto: 'Bs 2000' }), 'papel de otro pais');
pasa(foto({ banco: 'no visible' }), 'papel sin banco');
pasa('[El cliente envio un COMPROBANTE de pago. Datos leidos: Monto: $20.00, Banco: Pichincha, Referencia: 77770001]', 'captura leida antes de este cambio');
pasa(foto(), 'el mayor', { modo: 'mayor' });
chk(!pasa(foto({ papel: 'no', banco: 'Zelle' }), 'Zelle').avisoFrase, 'Zelle sin aviso');
const cer = revisar([foto(), CTA], null, { ahora: CERRADO });
chk(cer.estadoOperacion === 'falta_frase' && !cer.enEspera, 'cerrados: tambien se frena (no queda en espera)', cer.estadoOperacion);
const cer2 = revisar([CON], cer.operacionNueva, { ahora: CERRADO + 300000, id: 'N' });
chk(cer2.estadoOperacion === 'completo' && cer2.enEspera, 'y con la frase queda para la apertura');

console.log('=== transferencia por la app sin la frase: pasa con aviso ===');
const app = o => foto({ papel: 'no', motivo: 'Pago', ...o });
const p1 = pasa(app(), 'primera vez');
chk(/Para la próxima es \*obligatorio\*/.test(p1.avisoFrase) && p1.avisoFrase.includes(FRASE), 'aviso suave', p1.avisoFrase);
const fila = (texto, estado = 'enviada') => [{ id: 1, estado, creado: new Date(ABIERTO - 864e5).toISOString(), id_msg_captura: 'Z', cuentas: [], capturas: [{ id: 'Z', ref: '55550000', monto: 5, banco: 'Banco Pichincha', texto }] }];
chk(/Ya te lo habíamos pedido/.test(pasa(app(), 'reincide', { filas: fila(app({ ref: '55550000' })) }).avisoFrase), 'aviso fuerte');
chk(/próxima/.test(pasa(app(), 'el anterior si la traia', { filas: fila(app({ motivo: FRASE, ref: '55550000' })) }).avisoFrase), 'aviso suave');
chk(/próxima/.test(pasa(app(), 'el anterior no mostraba el concepto', { filas: fila(app({ motivo: 'no aparece', ref: '55550000' })) }).avisoFrase), 'aviso suave');
chk(!pasa(app({ motivo: FRASE }), 'con la frase').avisoFrase, 'sin aviso');
const rf = fin(LISTO, p1);
const ms = new Function('$json', '$', cod(ia, 'Separar Respuesta'))(rf, () => ({ first: () => ({ json: {} }) }));
chk(ms.length === 2 && ms[0].json.output === LISTO && ms[1].json.output === p1.avisoFrase, 'dos mensajes: la confirmacion y el aviso', JSON.stringify(ms));

console.log('=== a los 15 minutos ===');
const prep = ro => new Function('$', cod(ia, 'Preparar Vigilancia Monto'))(n => ({ first: () => ({ json: n === 'Revisar Operacion' ? ro : { jid: '593900000000@s.whatsapp.net', nombreCargado: 'Ana Prueba' } }) }))[0].json;
const ent = prep(a);
chk(ent.modo === 'frase' && ent.token, 'el bot lo pide', JSON.stringify(ent));
const avisa = op => new Function('$', cod(vig, 'Decidir Aviso Frase'))(n => ({ first: () => ({ json: n === 'Cuando lo Llama el Bot' ? ent : { operacion: op } }) }));
chk(/VOUCHER SIN LA FRASE \(15 min/.test(avisa(a.operacionNueva)[0]?.json.aviso) && /Ana Prueba \(\+593900000000\)\nDepósito: \$20\n/.test(avisa(a.operacionNueva)[0].json.aviso), 'si sigue sin mandarla, avisa', JSON.stringify(avisa(a.operacionNueva)));
chk(avisa(d.operacionNueva).length === 1 && avisa(b.operacionNueva).length === 0 && avisa(null).length === 0, 'si ya la mando, no');
const va = (n, i = 0) => vig.connections[n].main[i].map(x => x.node).join();
chk(va('Es Escalar?', 1) === 'Es Frase?' && va('Es Frase?') === 'Esperar 15 min la Frase' && va('Es Frase?', 1) === 'Esperar 10 min' && va('Esperar 15 min la Frase') === 'Redis Leer Operacion 3'
  && va('Redis Leer Operacion 3') === 'Decidir Aviso Frase' && va('Decidir Aviso Frase') === 'Avisar al Grupo', 'las conexiones; lo del deposito que no cuadra sigue igual');

console.log('=== la nota en el grupo ===');
const cap = r => r.registro.capturas;
const sep = r => new Function('$', '$input', cod(pub, 'Separar Fotos'))(() => ({ all: () => [], first: () => ({ json: { nombreMostrar: 'Ana', idImagen: r.idImagen, registro: r.registro } }) }), {})[0].json.texto;
const borrosa = revisar([foto({ legible: 'no' }), CTA]);
chk(sep(borrosa) === 'Cliente: Ana\n⚠️ Revisar la frase del voucher' && sep(b) === 'Cliente: Ana', 'de dia: solo si no se leyo bien', sep(borrosa));
const agr = r => new Function('$', '$input', cod(noche, 'Agrupar Operaciones'))(() => ({ all: () => [] }), { all: () => [{ json: { id: 1, estado: 'en_espera', whatsapp: '593900000000', nombre_cliente: 'Ana', id_msg_captura: r.idImagen, capturas: cap(r), cuentas: [] } }] })[0].json;
const sepN = r => new Function('$', cod(noche, 'Separar Fotos'))(() => ({ first: () => ({ json: agr(r) }) }))[0].json.texto;
chk(sepN(borrosa) === 'Cliente: Ana\n⚠️ Revisar la frase del voucher' && sepN(b) === 'Cliente: Ana', 'al abrir: igual', sepN(borrosa));
chk(/deposita(s)? en efectivo.*a mano/.test(cod(ia, 'Detectar Cuenta Ecuador')) && cod(ia, 'Detectar Cuenta Ecuador').includes("const FRASE_JK = '" + FRASE + "'"), 'el aviso de antes de depositar habla del papel');
// 30/12: al pedir la frase salia tambien el aviso largo, porque el telefono de la frase esta dentro del texto de la cuenta
const DATOS = '*CUENTA AUTORIZADA USD*\nBanco Pichincha 2200000001\nBanco Guayaquil 0044000002\nTitular Empresa\nMOTIVO DE PAGO: contactanos al 0961230380';
const largo = (output, datos = DATOS) => new Function('$', cod(ia, 'Detectar Cuenta Ecuador'))(n => ({ first: () => ({ json: n === 'Code in JavaScript' ? { modo: 'detal', cuentas: [{ Pais: 'Ecuador', Datos: datos }] }
  : n === 'Respuesta Final' ? { output } : { body: { data: { key: { remoteJid: '593900000000@s.whatsapp.net' } } } } }) })).length;
for (const r of [a, c, l1, l2]) chk(largo(r.fraseNota) === 0, 'al pedir la frase no sale el aviso largo', r.fraseNota);
chk(largo(a.fraseNota, DATOS.replace('contactanos al 0961230380', '0961 230 380')) === 0, 'aunque el numero este suelto en la hoja');
chk(largo(LISTO) === 0 && largo('Aquí tienes 👇\n' + DATOS) === 1 && largo('Deposita a la 2200000001') === 1 && largo('Guayaquil 0044 000 002') === 1, 'al pasar la cuenta si sale, como siempre');
for (const w of [ia, med, vig, pub, noche]) for (const n of w.nodes) if (n.parameters.jsCode){ chk(!n.parameters.jsCode.includes('__FRASE_VOUCHER__'), n.name); }
console.log(f ? 'FALLARON ' + f : 'TODO OK'); process.exit(f ? 1 : 0);
