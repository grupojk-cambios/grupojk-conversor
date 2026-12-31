// ===== CLIENTES DEL MAYOR QUE CAMBIAN DE NUMERO (31/12, Kelvin: "que cuando los clientes cambien de numero los atienda en sus grupos") =====
// Vive SOLO aqui; lo copia build_mayor.ps1 (nodos "1.1 Revisar Autor", "1.6 Decidir Numero", "1.9 Armar Aviso" y "1.11 Solo la Primera Vez").
//   - Escribe un numero que no esta en el grupo, con el MISMO nombre de WhatsApp que usa el cliente (o su operador) en ESE grupo:
//     es la misma persona. Se agrega su numero al grupo (los de antes quedan), se atiende ese mensaje y se avisa una vez.
//   - Con otro nombre: NO se atiende (hay dinero de por medio); se avisa una sola vez que un numero no registrado escribio ahi.
//   - Si Kelvin quita un numero que agrego el bot, el bot no lo vuelve a agregar.
// WhatsApp no le avisa al bot que alguien cambio de numero, y el numero interno (LID) tambien cambia: queda el nombre.
const CAMPOS_NUM_JK = ['cliente_whatsapp', 'operador_extra_whatsapp', 'operadora_whatsapp', 'operadores_caja'];
const ult9NumJK = x => String(x || '').replace(/\D/g, '').slice(-9);
const listaNumJK = v => [].concat(v || []).join(',').split(/[,;\s]+/).filter(Boolean);
const estaEnNumJK = (campo, ids) => listaNumJK(campo).some(n => ids.some(i => i && ult9NumJK(i) === ult9NumJK(n)));

// "JESÚS  Prueba 🌻" -> "jesus prueba"
const nombreNumJK = s => String(s || '').normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const GENERICOS_NUM_JK = ('cliente clientes operador operadora operadores ventas venta cambio cambios envio envios remesa remesas giro giros casa tienda negocio '
  + 'whatsapp business usuario user admin administrador atencion soporte contacto personal trabajo nuevo numero telefono celular movil iphone samsung android '
  + 'de del la el los las al y a mi yo dios amor bendecido bendecida gracias hola pedidos pedido').split(' ');
const COMUNES_NUM_JK = ('maria jose juan luis carlos jesus ana pedro miguel angel david daniel andres jorge manuel antonio francisco rafael alejandro fernando '
  + 'ricardo eduardo roberto mario victor oscar javier sergio diego gabriel samuel kevin kelvin jhon john jean carmen rosa luz elena laura andrea paola diana '
  + 'gabriela daniela patricia sandra claudia monica veronica karina carolina katherine jessica yessica alejandra valentina sofia isabel julio julia cesar '
  + 'edgar franklin william wilmer alberto enrique ramon raul ivan hector pablo martin adrian nelson omar freddy edwin leonardo marcos ruben gustavo lucia '
  + 'marta martha gloria teresa beatriz mariana natalia adriana yolanda blanca elizabeth stephanie estefania vanessa johana joana').split(' ');
// ¿Ese nombre prueba algo? Ni vacio, ni un signo, ni generico, ni un nombre de pila solo (hay muchas Marias), ni uno del equipo.
function nombreSirveJK(s){
  if (/@(lid|s\.whatsapp)/i.test(String(s || ''))) return false;
  const n = nombreNumJK(s), p = n.split(' ').filter(Boolean);
  if ((n.match(/\p{L}/gu) || []).length < 4) return false;
  if (/\bjk\b|cambiosjk|atencion al cliente|\boperador/.test(n)) return false;
  if (p.every(w => GENERICOS_NUM_JK.includes(w))) return false;
  return !(p.length === 1 && COMUNES_NUM_JK.includes(p[0]));
}

// Quien escribio, SOLO si es alguien que no esta registrado en ese grupo de clientes (si no, null: todo sigue como siempre).
// Los grupos de proveedores no entran. Tampoco cuentan stickers, reacciones, ediciones, borrados ni mensajes del sistema.
function autorNuevoJK(entrada){
  const g = (entrada && entrada.grupo) || {}, ev = (entrada && entrada.data) || {}, k = ev.key || {};
  if (g.tipo !== 'cliente' || g.activo === false || g.proveedor === true || !g.grupo_jid) return null;
  if (!k.id || k.fromMe === true || ev.borrado) return null;
  let m = ev.message || {};
  for (let i = 0; i < 4; i++){
    const d = (m.ephemeralMessage || m.viewOnceMessage || m.viewOnceMessageV2 || m.documentWithCaptionMessage || {}).message;
    if (!d) break;
    m = d;
  }
  const texto = String(m.conversation || (m.extendedTextMessage || {}).text || '').trim();
  if (!texto && !m.imageMessage && !m.audioMessage && !m.videoMessage && !m.documentMessage) return null;
  const ids = [k.participantAlt, k.participant, k.remoteJidAlt].map(x => String(x || ''));
  const solo = x => String(x || '').split('@')[0].split(':')[0].replace(/\D/g, '');
  const numero = solo(ids.find(x => /@s\.whatsapp\.net$/.test(x))), lid = solo(ids.find(x => /@lid$/.test(x)));
  const id = numero || lid;
  if (id.length < 9 || CAMPOS_NUM_JK.some(c => estaEnNumJK(g[c], [numero, lid]))) return null;
  return { id, numero, lid, nombre: String(ev.pushName || '').slice(0, 60), clave: g.grupo_jid + ':' + ult9NumJK(id) };
}

// grupos = la tabla grupos_mayor recien leida; filas = lo guardado de ese grupo y lo que ese numero escribio en otros;
// marca = si el bot ya habia agregado ese numero a ese grupo.
function decidirNumeroJK(grupoViejo, autor, grupos, filas, marca){
  const ids = [autor.numero, autor.lid], nada = motivo => ({ accion: 'nada', motivo });
  const g = (grupos || []).find(x => x && x.grupo_jid === grupoViejo.grupo_jid);
  if (!g || g.activo === false) return nada('no se pudo leer el grupo');
  if (CAMPOS_NUM_JK.some(c => estaEnNumJK(g[c], ids))) return { accion: 'nada', motivo: 'ya estaba agregado', grupo: g };   // lo acaba de agregar el mensaje anterior
  if ((grupos || []).some(x => x && x.grupo_jid !== g.grupo_jid && CAMPOS_NUM_JK.some(c => estaEnNumJK(x[c], ids)))) return nada('es de otro grupo');
  if (marca) return nada('Kelvin lo quito');
  if ((filas || []).some(f => f && f.error)) return nada('no se pudo leer lo guardado');
  const guardadas = (filas || []).filter(f => f && f.grupo_jid);
  const mio = f => !!autor.numero && ult9NumJK(f.autor_numero) === ult9NumJK(autor.numero);
  const destinos = (grupos || []).filter(x => x && x.tipo !== 'cliente').map(x => x.grupo_jid);
  if (guardadas.some(f => mio(f) && destinos.includes(f.grupo_jid))) return nada('escribe en los grupos del equipo');
  if (!nombreSirveJK(autor.nombre)) return { accion: 'avisar', motivo: 'el nombre no prueba nada' };
  const yo = nombreNumJK(autor.nombre), roles = new Set();
  for (const f of guardadas){
    if (f.grupo_jid !== g.grupo_jid || mio(f)) continue;
    let d = f.datos; if (typeof d === 'string'){ try { d = JSON.parse(d); } catch(e){ d = {}; } }
    if (nombreNumJK((d || {}).autor_nombre) !== yo) continue;
    const campo = f.autor_rol === 'cliente' ? 'cliente_whatsapp' : f.autor_rol === 'operador_extra' ? 'operador_extra_whatsapp' : '';
    // ese numero ya no esta en el grupo: su mensaje viejo no prueba nada
    if (campo && f.autor_numero && !estaEnNumJK(g[campo], [f.autor_numero])) continue;
    roles.add(campo || 'dudoso');           // Kelvin, la operadora u otro desconocido con ese mismo nombre
  }
  if (roles.size !== 1 || roles.has('dudoso')) return { accion: 'avisar', motivo: roles.size ? 'ese nombre lo usan varios' : 'otro nombre' };
  const campo = [...roles][0], antes = String(g[campo] || '');
  if (!antes) return { accion: 'avisar', motivo: 'sin numero anterior' };
  const despues = antes.replace(/[,;\s]+$/, '') + ',' + autor.id;
  return { accion: 'agregar', motivo: 'mismo nombre', campo, antes, despues, grupo: Object.assign({}, g, { [campo]: despues }) };
}

function avisoNumeroJK(accion, grupoNombre, autor, campo){
  const datos = 'Grupo: ' + grupoNombre + '\nNombre en WhatsApp: ' + (String(autor.nombre || '').trim() || '(sin nombre)') + '\nNúmero: termina en ' + String(autor.id).slice(-4);
  if (accion === 'agregar') return '📱 *CAMBIO DE NÚMERO*\n\n' + datos + '\n\nTiene el mismo nombre que ' + (campo === 'operador_extra_whatsapp' ? 'el operador del cliente' : 'el cliente')
    + ' en ese grupo: ya le agregué el número y lo estoy atendiendo. Los de antes siguen igual.\n\nSi no es esa persona, borra ese número en Supabase (tabla grupos_mayor, columna ' + campo + ') y no lo vuelvo a agregar.';
  return '⚠️ *NÚMERO NO REGISTRADO*\n\n' + datos + '\n\nEscribió en ese grupo y no lo atendí, porque no sé si es el cliente.\n\nSi es él, agrega su número en Supabase (tabla grupos_mayor, columna cliente_whatsapp), separado con una coma. No te vuelvo a avisar de este número.';
}
