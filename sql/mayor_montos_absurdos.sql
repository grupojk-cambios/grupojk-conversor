-- MAYOR: MONTOS ABSURDOS (20/12/2026, Kelvin: "¿por qué el bot no responde al cierre del día?").
-- Se corre UNA vez en Supabase (proyecto "Cambios JK app", SQL Editor). No borra nada.
--
-- Qué pasó: el 18/12 una nota de Kelvin en COBROS ("@<telefono> no paso (-$ entregas)", sin emoji, era info para el cobrador)
-- se anotó en vigilancia_rst_mayor como "COBROS ENTREGA -<15 cifras>$". Desde el 19/12 la vista caja_consulta (el cierre del
-- día) da "numeric field overflow" en TODOS los bancos, porque suma la tabla completa antes de quedarse con un banco.
--
-- Arreglo:
--   1) monto_de_resumen() ya no devuelve montos de más de 100.000$ (devuelve NULL = no suma). Así una fila mala no vuelve a tumbar
--      el cierre, el corte ni la caja (todas las vistas usan esta función).
--   2) Copia de respaldo de las filas con montos absurdos (tabla respaldo_montos_absurdos) y se les quita el monto del resumen
--      ("... SIN MONTO (...)"). La fila NO se borra.

-- 1) La función, con tope de 100.000$ (mismo patrón que sql/mayor_gastos_corte.sql: acepta el "-" de los gastos)
create or replace function public.monto_de_resumen(t text) returns numeric language sql immutable as $$
  select case when abs(m) <= 100000 then m else null end
  from (select nullif(substring(coalesce(t, '') from '(-?[0-9]+(?:\.[0-9]+)?)\s*\$'), '')::numeric as m) x
$$;

-- 2a) Respaldo (una copia exacta de cada fila antes de tocarla)
create table if not exists public.respaldo_montos_absurdos as
  select now() as respaldado_en, v.* from public.vigilancia_rst_mayor v where false;
-- (sin politicas = la clave publica no la puede leer)
alter table public.respaldo_montos_absurdos enable row level security;

insert into public.respaldo_montos_absurdos
select now(), v.*
from public.vigilancia_rst_mayor v
where abs(nullif(substring(coalesce(v.resumen, '') from '(-?[0-9]+(?:\.[0-9]+)?)\s*\$'), '')::numeric) > 100000;

-- 2b) Quitarles el monto del resumen (queda "COBROS ENTREGA SIN MONTO (@... no paso (-$ entregas))")
update public.vigilancia_rst_mayor v
set resumen = regexp_replace(v.resumen, '-?[0-9]+(\.[0-9]+)?\s*\$', 'SIN MONTO')
where abs(nullif(substring(coalesce(v.resumen, '') from '(-?[0-9]+(?:\.[0-9]+)?)\s*\$'), '')::numeric) > 100000;

-- 3) Para revisar: la 1ra consulta lista lo respaldado; las otras deben salir VACÍAS (ningún monto de más de 100.000$).
select id, banco, cobro, resumen from public.respaldo_montos_absurdos order by respaldado_en desc, id;
select id, cobrador, monto_usd from public.entregas_cobradores where abs(monto_usd) > 100000;
select id, cobrador, total_usd from public.cortes_cobradores where abs(total_usd) > 100000;
