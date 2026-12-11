-- MAYOR: REPORTE / CIERRE TOTAL DEL DIA POR BANCO (30/11/2026, pedido de Kelvin).
-- Se corre UNA vez en Supabase (SQL Editor), DESPUES de sql/mayor_caja_recibido.sql.
-- 10/12: volver a correrla (agrega n_gastos: el corte muestra los gastos aparte de los RST). No borra nada.
--
-- Cuando en el grupo de un banco escriben "reporte del dia" / "cierre del dia" (o "reporte total" / "cierre total"):
--   1) Suma cada corte del dia (Corte 1 + Corte 2 + Corte 3...) de cortes_cobradores
--   2) Suma si quedaron RST cobrados despues del ultimo corte (sin cortar)
--   3) Compara contra la suma directa de TODOS los RST cobrados hoy en vigilancia_rst_mayor
--   4) Muestra si cuadra exacto o si hay diferencia, mas los no cobrados / pendientes del dia.
--
-- Reutiliza la vista public.caja_consulta (clave = 'diario:<grupo_jid>:<AAAA-MM-DD>') para no sumar nodos en n8n.

create or replace view public.caja_consulta as
with dias as (
  select distinct grupo_jid, (hasta at time zone 'America/Guayaquil')::date as dia
  from public.cortes_cobradores
  where grupo_jid is not null and grupo_jid <> ''
  union
  select distinct grupo_jid, (coalesce(cobro_en, recibido_en) at time zone 'America/Guayaquil')::date as dia
  from public.vigilancia_rst_mayor
  where grupo_jid is not null and grupo_jid <> ''
),
cortes_dia as (
  select grupo_jid,
         (hasta at time zone 'America/Guayaquil')::date as dia,
         jsonb_agg(
           jsonb_build_object(
             'n', rn,
             'hora', to_char(hasta at time zone 'America/Guayaquil', 'HH24:MI'),
             'cobrador', coalesce(nullif(cobrador_nombre, ''), cobrador),
             'n_rst', coalesce(n_rst, 0),
             'total', coalesce(total_usd, 0)::numeric(12, 2)
           ) order by hasta asc, id asc
         ) as cortes,
         coalesce(sum(total_usd), 0)::numeric(12, 2) as suma_cortes,
         coalesce(sum(n_rst), 0)::integer as n_rst_cortes,
         max(hasta) as ultimo_corte
  from (
    select *, row_number() over (partition by grupo_jid, (hasta at time zone 'America/Guayaquil')::date order by hasta asc, id asc) as rn
    from public.cortes_cobradores
    where grupo_jid is not null and grupo_jid <> ''
  ) t
  group by grupo_jid, (hasta at time zone 'America/Guayaquil')::date
),
rst_dia as (
  select v.grupo_jid,
         (coalesce(v.cobro_en, v.recibido_en) at time zone 'America/Guayaquil')::date as dia,
         count(*) filter (where v.cobro = 'cobrado')::integer as rst_dia_n,
         coalesce(sum(public.monto_de_resumen(v.resumen)) filter (where v.cobro = 'cobrado'), 0)::numeric(12, 2) as rst_dia_usd,
         count(*) filter (where v.cobro in ('no_cobrado', 'verificar', 'danado'))::integer as no_cobrados_n,
         coalesce(sum(public.monto_de_resumen(v.resumen)) filter (where v.cobro in ('no_cobrado', 'verificar', 'danado')), 0)::numeric(12, 2) as no_cobrados_usd,
         count(*) filter (where v.cobro = 'pendiente')::integer as pendientes_n,
         coalesce(sum(public.monto_de_resumen(v.resumen)) filter (where v.cobro = 'pendiente'), 0)::numeric(12, 2) as pendientes_usd
  from public.vigilancia_rst_mayor v
  where v.grupo_jid is not null and v.grupo_jid <> ''
  group by v.grupo_jid, (coalesce(v.cobro_en, v.recibido_en) at time zone 'America/Guayaquil')::date
),
sin_cortar as (
  select v.grupo_jid,
         (coalesce(v.cobro_en, v.recibido_en) at time zone 'America/Guayaquil')::date as dia,
         count(*)::integer as sin_cortar_rst,
         coalesce(sum(public.monto_de_resumen(v.resumen)), 0)::numeric(12, 2) as sin_cortar_usd
  from public.vigilancia_rst_mayor v
  left join (
    select grupo_jid, (hasta at time zone 'America/Guayaquil')::date as dia, max(hasta) as ultimo
    from public.cortes_cobradores
    where grupo_jid is not null and grupo_jid <> ''
    group by grupo_jid, (hasta at time zone 'America/Guayaquil')::date
  ) k on k.grupo_jid = v.grupo_jid
     and k.dia = (coalesce(v.cobro_en, v.recibido_en) at time zone 'America/Guayaquil')::date
  where v.cobro = 'cobrado'
    and v.grupo_jid is not null and v.grupo_jid <> ''
    and (k.ultimo is null or coalesce(v.cobro_en, v.recibido_en) > k.ultimo)
  group by v.grupo_jid, (coalesce(v.cobro_en, v.recibido_en) at time zone 'America/Guayaquil')::date
),
ultimo_corte_banco as (
  select grupo_jid, max(hasta) as ultimo
  from public.cortes_cobradores
  where grupo_jid is not null and grupo_jid <> ''
    and (hasta at time zone 'America/Guayaquil')::date = (now() at time zone 'America/Guayaquil')::date
  group by grupo_jid
),
corte_banco_por_cobrador as (
  select v.grupo_jid,
         coalesce(nullif(v.cobrado_por, ''), 'sin_cobrador') as cobrador,
         max(nullif(v.cobrado_por_nombre, ''))               as cobrador_nombre,
         count(*)::integer                                   as n_rst,
         -- (10/12) cuantos de esos son GASTOS (monto negativo, "-70$ gasoil"): el corte los muestra aparte, no como RST
         (count(*) filter (where public.monto_de_resumen(v.resumen) < 0))::integer as n_gastos,
         coalesce(sum(public.monto_de_resumen(v.resumen)), 0)::numeric(12, 2) as total_usd,
         u.ultimo                                            as ultimo_corte
  from public.vigilancia_rst_mayor v
  left join ultimo_corte_banco u on u.grupo_jid = v.grupo_jid
  where v.cobro = 'cobrado'
    and v.grupo_jid is not null and v.grupo_jid <> ''
    and (coalesce(v.cobro_en, v.recibido_en) at time zone 'America/Guayaquil')::date = (now() at time zone 'America/Guayaquil')::date
    and (u.ultimo is null or coalesce(v.cobro_en, v.recibido_en) > u.ultimo)
  group by v.grupo_jid, coalesce(nullif(v.cobrado_por, ''), 'sin_cobrador'), u.ultimo
),
corte_banco_hoy as (
  select grupo_jid,
         sum(n_rst)::bigint                              as n_rst,
         sum(n_gastos)::bigint                           as n_gastos,
         sum(total_usd)::numeric(12, 2)                  as total_usd,
         max(ultimo_corte)                               as ultimo_corte,
         jsonb_agg(
           jsonb_build_object(
             'cobrador', cobrador,
             'nombre', coalesce(cobrador_nombre, cobrador),
             'n_rst', n_rst,
             'n_gastos', n_gastos,
             'total_usd', total_usd
           ) order by total_usd desc, cobrador asc
         )                                               as cobradores
  from corte_banco_por_cobrador
  group by grupo_jid
)
select 'cobrador:' || p.cobrador        as clave,
       p.cobrador, p.cobrador_nombre, p.n_rst, p.total_usd, p.ultimo_corte,
       null::timestamptz                as hasta,
       c.debe_entregar,
       null::jsonb                      as detalle
from public.corte_pendiente p
left join public.caja_cobradores c on c.cobrador = p.cobrador
union all
select 'banco:' || b.grupo_jid          as clave,
       b.grupo_jid                      as cobrador,
       null::text                       as cobrador_nombre,
       b.n_rst,
       b.total_usd,
       b.ultimo_corte,
       null::timestamptz                as hasta,
       null::numeric(12, 2)             as debe_entregar,
       jsonb_build_object('cobradores', b.cobradores, 'n_gastos', b.n_gastos) as detalle
from corte_banco_hoy b
union all
select 'corte:' || k.mensaje_id         as clave,
       k.cobrador, k.cobrador_nombre, k.n_rst, k.total_usd,
       null::timestamptz                as ultimo_corte,
       k.hasta,
       c.debe_entregar,
       null::jsonb                      as detalle
from public.cortes_cobradores k
left join public.caja_cobradores c on c.cobrador = k.cobrador
where k.mensaje_id is not null
union all
select 'diario:' || d.grupo_jid || ':' || to_char(d.dia, 'YYYY-MM-DD') as clave,
       d.grupo_jid                      as cobrador,
       to_char(d.dia, 'YYYY-MM-DD')     as cobrador_nombre,
       coalesce(r.rst_dia_n, 0)::bigint as n_rst,
       coalesce(r.rst_dia_usd, 0)::numeric(12, 2) as total_usd,
       c.ultimo_corte                   as ultimo_corte,
       null::timestamptz                as hasta,
       coalesce(c.suma_cortes, 0)::numeric(12, 2) as debe_entregar,
       jsonb_build_object(
         'cortes',          coalesce(c.cortes, '[]'::jsonb),
         'suma_cortes',     coalesce(c.suma_cortes, 0)::numeric(12, 2),
         'n_rst_cortes',    coalesce(c.n_rst_cortes, 0),
         'sin_cortar_usd',  coalesce(s.sin_cortar_usd, 0)::numeric(12, 2),
         'sin_cortar_rst',  coalesce(s.sin_cortar_rst, 0),
         'rst_dia_usd',     coalesce(r.rst_dia_usd, 0)::numeric(12, 2),
         'rst_dia_n',       coalesce(r.rst_dia_n, 0),
         'no_cobrados_n',   coalesce(r.no_cobrados_n, 0),
         'no_cobrados_usd', coalesce(r.no_cobrados_usd, 0)::numeric(12, 2),
         'pendientes_n',    coalesce(r.pendientes_n, 0),
         'pendientes_usd',  coalesce(r.pendientes_usd, 0)::numeric(12, 2)
       )                                as detalle
from dias d
left join cortes_dia c on c.grupo_jid = d.grupo_jid and c.dia = d.dia
left join rst_dia    r on r.grupo_jid = d.grupo_jid and r.dia = d.dia
left join sin_cortar s on s.grupo_jid = d.grupo_jid and s.dia = d.dia;
