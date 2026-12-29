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
