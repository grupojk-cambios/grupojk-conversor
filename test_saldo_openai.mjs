// Prueba la alarma de saldo de OpenAI con el codigo que va en workflow_saldo_openai.json (correr antes build_saldo_openai.ps1).
import { readFileSync } from 'fs';
const wf = JSON.parse(readFileSync('workflow_saldo_openai.json', 'utf8'));
const nodo = n => wf.nodes.find(x => x.name === n);
let fallos = 0;
const chk = (ok, e, d) => { if (!ok) fallos++; console.log('  ' + (ok ? 'OK   ' : 'FALLO') + ' ' + e + (ok ? '' : '  -> ' + JSON.stringify(d))); };

const OK = { statusCode: 200, body: {} };
const SIN = { statusCode: 429, body: { error: { message: 'You have no credits remaining', code: 'insufficient_quota' } } };
const gasto = (...v) => ({ statusCode: 200, body: { data: v.map(x => ({ results: x === null ? [] : [{ amount: { value: x, currency: 'usd' } }] })) } });
const EC = s => Date.parse('2026-12-23T' + s + ':00-05:00');
// Corre el nodo "Decidir" como lo corre n8n
function correr(estado, g, prueba, ahora){
  const datos = { 'Leer Estado': { estado: estado ? JSON.stringify(estado) : null }, 'Leer Gasto': g, 'Probar OpenAI': prueba };
  const real = Date.now; Date.now = () => ahora;
  try {
    const r = new Function('$', nodo('Decidir').parameters.jsCode)(n => ({ first: () => ({ json: datos[n] }) }))[0].json;
    return { estado: JSON.parse(r.estado), texto: r.texto };
  } finally { Date.now = real; }
}
const preparar = v => JSON.parse(new Function('$input', nodo('Preparar Saldo').parameters.jsCode)({ first: () => ({ json: { [nodo('Anotar Saldo').parameters.formFields.values[0].fieldLabel]: v } }) })[0].json.estado);

console.log('Anotar el saldo y bajar hasta 1$');
let e = preparar('9,99');
chk(e.saldo === 9.99 && e.nuevo, 'el formulario entiende 9,99', e);
let r = correr(e, gasto(1.24), OK, EC('10:00'));
chk(/Anotado: quedan \$9\.99/.test(r.texto) && r.estado.gastoBase === 1.24, 'confirma y no resta lo gastado antes de anotar', r);
r = correr(r.estado, gasto(1.24, null, 3), OK, EC('10:30'));
chk(r.texto === '' && r.estado.queda === 6.99, 'con 6.99 no avisa', r);
r = correr(r.estado, gasto(1.24, 3, 5.98), OK, EC('11:00'));
chk(r.texto === '' && r.estado.queda === 1.01, 'con 1.01 todavia no avisa', r);
r = correr(r.estado, gasto(1.24, 3, 5.99), OK, EC('11:30'));
chk(/ALARMA: QUEDA POCO/.test(r.texto) && /\$1\.00/.test(r.texto), 'con 1.00 suena la alarma', r);
const bajo = r.estado;
chk(correr(bajo, gasto(1.24, 9), OK, EC('12:00')).texto === '', 'a la media hora no repite');
chk(/ALARMA/.test(correr(bajo, gasto(1.24, 9), OK, EC('13:30')).texto), 'a las 2 horas repite');
chk(correr(bajo, gasto(1.24, 9), OK, EC('23:00')).texto === '', 'de noche no repite');
chk(/ALARMA/.test(correr({ saldo: 5, gastoBase: 0, desde: 1 }, gasto(4.5), OK, EC('03:00')).texto), 'la primera alarma suena aunque sea de noche');

console.log('Saldo agotado');
r = correr(bajo, gasto(1.24, 9.9), SIN, EC('12:00'));
chk(/SE ACABÓ/.test(r.texto), 'pasa de poco a agotado y avisa enseguida', r);
chk(/SE ACABÓ/.test(correr(r.estado, gasto(1.24, 9.9), SIN, EC('13:00')).texto), 'agotado se repite cada hora');
chk(/SE ACABÓ/.test(correr(null, { error: 'x' }, SIN, EC('12:00')).texto), 'avisa aunque no haya saldo anotado ni se lea el gasto');
chk(!/ALARMA/.test(correr(bajo, gasto(1.24, 9), { statusCode: 429, body: { error: { code: 'rate_limit_exceeded' } } }, EC('12:00')).texto), 'un limite de velocidad no es saldo agotado');
chk(/todavía responde/.test(correr(r.estado, gasto(1.24, 11), OK, EC('13:00')).texto), 'recargo sin anotar: le pide anotar el saldo');
r = correr(preparar(20), gasto(1.24, 11), OK, EC('14:00'));
chk(/quedan \$20\.00/.test(r.texto) && r.estado.tipo === '', 'al anotar la recarga la alarma se apaga', r);
chk(/ALARMA/.test(correr(preparar(0.5), gasto(1), OK, EC('14:00')).texto), 'si anota menos de 1 suena de una vez');

console.log('Fallas');
chk(/me falta saber/.test(correr(null, gasto(1), OK, EC('10:00')).texto), 'sin saldo anotado lo pide');
let f = { saldo: 9, gastoBase: 0, desde: 1 };
const mala = { statusCode: 401, body: { error: {} } };
r = correr(f, mala, OK, EC('10:00')); chk(r.texto === '', 'una falla suelta no molesta', r);
r = correr(r.estado, mala, OK, EC('10:30')); r = correr(r.estado, mala, OK, EC('11:00'));
chk(/No pude leer/.test(r.texto) && /401/.test(r.texto), 'a la tercera falla seguida avisa', r);
chk(correr(r.estado, mala, OK, EC('15:00')).texto === '', 'y no lo repite el mismo dia');
chk(correr(r.estado, gasto(1), OK, EC('15:00')).estado.fallas === 0, 'al volver a leer se reinicia');
r = correr({ saldo: 9, desde: 1, nuevo: true }, mala, OK, EC('10:00'));
chk(/Anoté el saldo, pero/.test(r.texto) && r.estado.saldo === 9, 'anotar con el gasto caido no pierde el saldo', r);

console.log('Workflow');
for (const [a, c] of Object.entries(wf.connections)) for (const s of c.main) for (const d of s) chk(nodo(a) && nodo(d.node), a + ' -> ' + d.node);
chk(!nodo('Leer Gasto').credentials, 'la Admin key no va en el archivo');
console.log(fallos ? '\n' + fallos + ' FALLOS' : '\nTODO OK'); process.exit(fallos ? 1 : 0);
