// ===== LA CUENTA QUE CAROLINA VERIFICA PASA A VENTAS MAYOR (Kelvin, 28/12) =====
// Carolina le pide la cuenta al bot por su privado. Cuando ella (o Kelvin, ahi mismo) le pone un emoji a ESE mensaje, el bot manda esa
// misma cuenta al grupo VENTAS MAYOR. Cualquier emoji = si; solo la X = no. UNICO sitio de estas reglas: lo copian build_ia_atencion
// (anota la cuenta que paso), build_v12 (deja pasar el emoji) y build_operadoras (decide y manda). Prueba: test_cuenta_ventas.mjs.
// El repositorio es publico: el telefono de Carolina no va escrito, solo su huella (se saca con huellaJK del numero en digitos).
const huellaJK = s => {
  let a = 0xdeadbeef ^ 7, b = 0x41c6ce57 ^ 7;
  for (const ch of String(s || '')){ const c = ch.charCodeAt(0); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
};
const HUELLA_CAROLINA = 'j7ydoxb7t9';
const esCarolinaJK = (...jids) => jids.some(j => /^\d+@s\.whatsapp\.net$/.test(String(j || '')) && huellaJK(String(j).replace(/\D/g, '')) === HUELLA_CAROLINA);
const hoyEcJK = () => new Date(Date.now() - 5 * 3600000).toISOString().slice(0, 10);
const esXJK = e => /[❌✖❎🚫⛔]/u.test(String(e || ''));
// Que cuenta es: su primer numero largo (aunque venga con espacios o guiones) o, si no tiene (Zelle), el correo. El primero y no cualquiera:
// la cedula y el telefono de contacto se repiten de una cuenta a otra.
const cualCuentaJK = t => (String(t || '').replace(/([0-9])[ .\-](?=[0-9])/g, '$1').match(/[0-9]{8,}/) || String(t || '').toLowerCase().match(/[\w.+-]+@[\w.-]+\w/) || [''])[0];
// ===== DIA CERRADO (Kelvin, 29/12) ===== un dia que no se trabaja (horario_jk.js) a Carolina no se le da cuenta ni su emoji la manda al grupo.
// Solo por DIA cerrado, no por la hora. Excepcion: la que Kelvin puso ese dia con "hoy pasa la..." (monedasJK) si se da y si puede salir.
// De esas cuentas (las que da el bot hoy), cuales puso el equipo hoy: sus numeros como los da cualCuentaJK.
function dichasHoyJK(crudo, cuentas){
  let v = crudo; try { if (typeof v === 'string') v = JSON.parse(v); } catch(e){ v = null; }
  const ids = v && v.dia === hoyEcJK() && v.cuentas ? Object.values(v.cuentas).map(x => String((x || {}).id || '')) : [];
  return (cuentas || []).filter(c => { const m = String((c || {}).Datos || '').match(/\d[\d\s-]{4,}\d/); return m && ids.some(id => id.endsWith('|' + m[0].replace(/\D/g, ''))); }).map(c => cualCuentaJK(c.Datos));
}
const diceCerradoJK = (cuandoAbre, que) => 'Hoy está cerrado, así que ' + (que || 'hoy no paso ninguna cuenta') + '. Abrimos ' + cuandoAbre + ' 🙏';
// Lo que la IA le iba a contestar a Carolina un dia cerrado: se quitan las cuentas que Kelvin no puso. guarda(t) = si lo de antes se deja (un precio).
function sinCuentasCerradoJK(texto, crudo, cuentas, cuandoAbre, guarda){
  const partes = String(texto || '').split(/^(?=[ \t]*\*?\s*cuenta\s+autorizada\b)/im), esCta = p => /^\s*\*?\s*cuenta\s+autorizada\b/i.test(p);
  const antes = partes.filter(p => !esCta(p)).join('').trim(), ctas = partes.filter(esCta), van = dichasHoyJK(crudo, cuentas), junto = antes.replace(/([0-9])[ .\-](?=[0-9])/g, '$1');
  const suelta = (cuentas || []).map(c => cualCuentaJK(c && c.Datos)).some(n => n && van.indexOf(n) === -1 && junto.indexOf(n) !== -1);
  const buenas = ctas.filter(p => van.indexOf(cualCuentaJK(p)) !== -1), asesor = !ctas.length && /\basesor/i.test(antes) && /\bcuentas?\b/i.test(antes);
  if (!suelta && !asesor && buenas.length === ctas.length) return texto;
  return [!suelta && !asesor && (buenas.length || guarda(antes)) ? antes : '', buenas.length ? '' : diceCerradoJK(cuandoAbre)].concat(buenas.map(p => p.trim())).filter(Boolean).join('\n');
}
