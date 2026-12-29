// Prueba de "Poner la cuenta de Ecuador de hoy" con cuentas INVENTADAS. Antes: build_poner_cuenta_hoy.ps1
import { readFileSync } from 'node:fs';
const wf = JSON.parse(readFileSync(new URL('./workflow_poner_cuenta_hoy.json', import.meta.url), 'utf8'));
const code = n => wf.nodes.find(x => x.name === n).parameters.jsCode;
let mal = 0;
const chk = (ok, que, extra) => { console.log((ok ? 'OK   ' : 'FALLA ') + que + (ok ? '' : ' -> ' + extra)); if (!ok) mal++; };
const correr = (nombre, filas, ultimos4, fecha, cambios = []) => {
  const ts = Date.parse(fecha + 'T13:00:00-05:00');
  class D extends Date { constructor(...a){ a.length ? super(...a) : super(ts); } static now(){ return ts; } }
  const $ = n => n === 'Calcular Cambio' ? { all: () => cambios.map(json => ({ json })) } : { first: () => ({ json: { ultimos4 } }) };
  try { return { r: new Function('$', '$input', 'Date', code(nombre))($, { all: () => filas.map(json => ({ json })) }, D).map(i => i.json) }; }
  catch(e){ return { e: e.message }; }
};
const F = (n, Metodo, num, Disponible = 'SI', Tipo = 'MAYOR', Pais = 'Ecuador') => ({ row_number: n, Pais, Metodo, Disponible, Datos: '*CUENTA AUTORIZADA USD*\n\n1) ' + num + '\n*' + Metodo + '*, "x"\nC.I 0900000000', Notas: Metodo + ' Prueba', Tipo });
const hoja = [ F(2, 'Banco Uno', '100000001', 'SI', 'MAYOR', 'Peru'), F(3, 'Pichincha Ahorro', '200000001'), F(4, 'Coop A', '200000002'), F(6, 'Coop B', '200000003'), F(7, 'Coop C', '200000004', 'NO'),
  F(8, 'Coop D', '200000005'), F(9, 'Guayaquil Ahorro', '200000006'), F(10, 'Mutualista Pichincha', '200000007'), F(11, '4 bancos', '200000008', 'SI', 'DETAL'), F(12, 'Coop E', '200009999'), F(13, 'Coop F', '300009999', 'NO') ];
const aplicar = (h, c) => h.map(f => c.find(x => x.row_number === f.row_number) || f);
const dias = ['2026-12-22','2026-12-23','2026-12-24','2026-12-25','2026-12-26','2026-12-27','2026-12-28'];
for (const dia of dias) {
  const finde = ['2026-12-25','2026-12-26','2026-12-27'].includes(dia);
  const si = finde ? ['0001','0006'] : ['0002','0003','0005','0007','200009999'];
  let yaEra = 0, cambio = 0;
  for (const n of si) {
    const a = correr('Calcular Cambio', hoja, n, dia);
    if (a.e) { chk(false, dia + ' ' + n, a.e); continue; }
    if (a.r[0].resultado) { yaEra++; continue; }
    cambio++;
    const h2 = aplicar(hoja, a.r), c = correr('Comprobar', h2, n, dia, a.r);
    chk(a.r.length === 2 && Object.keys(a.r[0]).join() === 'row_number,Pais,Metodo,Disponible,Datos,Notas,Tipo' && c.r && /^✅ Listo/.test(c.r[0].resultado), dia + ' pasa a ' + n, JSON.stringify(c));
    const vuelta = correr('Calcular Cambio', h2, /con (\d+)/.exec(c.r[0].para_deshacer)[1], dia);
    chk(JSON.stringify(aplicar(h2, vuelta.r)) === JSON.stringify(hoja), '   ...y se deshace igual', vuelta.e);
  }
  chk(yaEra === 1 && cambio === si.length - 1, dia + ': una sola ya era la de hoy', yaEra);
  for (const n of finde ? ['0002','0007'] : ['0001','0006']) chk(/no puede salir hoy/.test(correr('Calcular Cambio', hoja, n, dia).e), dia + ' no deja poner ' + n);
}
const err = (n, re, h = hoja) => { const a = correr('Calcular Cambio', h, n, dias[0]); chk(re.test(a.e || ''), '"' + n + '" -> ' + re, JSON.stringify(a)); };
err('', /Escribe los últimos 4/); err('0004', /está en NO/); err('0008', /No hay ninguna/); err('1234', /No hay ninguna/); err('9999', /Hay 2 cuentas/);
err('0002', /no trae la columna "Tipo"/, hoja.map(({ Tipo, ...f }) => f));
chk(/OJO/.test(correr('Comprobar', hoja, '0004', dias[0]).e), 'Comprobar avisa si no quedo');
const ia = readFileSync(new URL('./build_ia_atencion.ps1', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const bloque = ia.slice(ia.indexOf('// ===== CUENTAS con ROTACION DIARIA'), ia.indexOf('// ===== PERFIL DEL CLIENTE')).replace('__CIERRES_JK__', () => readFileSync(new URL('./cierres_jk.js', import.meta.url), 'utf8').replace(/\r/g, '').trimEnd());
chk(['Calcular Cambio','Comprobar'].every(n => code(n).replace(/\r/g, '').includes(bloque)), 'usa EL MISMO bloque de cuentas del bot');
console.log(mal ? mal + ' FALLAS' : 'TODO BIEN'); process.exit(mal ? 1 : 0);
