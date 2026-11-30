-- MAYOR: PEDIDOS FIADOS DEL MISMO DIA VS PREPAGO OBLIGATORIO POR GRUPO (30/11/2026, pedido de Kelvin).
-- Se corre UNA vez en Supabase (SQL Editor).
--
-- Por defecto todos los grupos siguen siendo PREPAGO OBLIGATORIO (permite_fiado = false).
-- Para activar "fiado del mismo dia" en un grupo de cliente especifico:
--   update public.grupos_mayor
--   set permite_fiado = true, limite_fiado_usd = 2000, bloquear_si_debe_ayer = true
--   where nombre = 'NOMBRE DEL GRUPO';
-- (Dejar limite_fiado_usd = null significa sin tope.)

alter table public.grupos_mayor
  add column if not exists permite_fiado boolean not null default false,
  add column if not exists limite_fiado_usd numeric(12, 2),
  add column if not exists bloquear_si_debe_ayer boolean not null default true;

comment on column public.grupos_mayor.permite_fiado is
  'true = se aprueban pedidos sin pago previo (fiado del mismo dia); false = prepago obligatorio (espera pago antes de procesar).';
comment on column public.grupos_mayor.limite_fiado_usd is
  'Tope maximo de deuda en USD para grupos con permite_fiado = true (null = sin tope).';
comment on column public.grupos_mayor.bloquear_si_debe_ayer is
  'true = si el grupo arrastra deuda de dias anteriores, se pausa el fiado hasta que pague lo de ayer.';

-- Vista de solo lectura para el recordatorio de cobro diario (5:00 pm y 7:30 pm Ecuador) y revision en Table Editor.
create or replace view public.fiados_pendientes_hoy as
with hoy_ec as (
  select (now() at time zone 'America/Guayaquil')::date as dia
),
diario as (
  select d.grupo_jid,
         coalesce(d.pagado, 0)::numeric(12, 2)        as pagado_hoy,
         coalesce(d.pedido, 0)::numeric(12, 2)        as pedido_hoy,
         coalesce(d.saldo_del_dia, 0)::numeric(12, 2) as saldo_hoy
  from public.saldo_mayor_diario d
  join hoy_ec h on h.dia = d.dia
)
select g.grupo_jid,
       g.nombre,
       g.publicar,
       g.limite_fiado_usd,
       g.bloquear_si_debe_ayer,
       coalesce(d.pagado_hoy, 0)::numeric(12, 2)                                       as pagado_hoy,
       coalesce(d.pedido_hoy, 0)::numeric(12, 2)                                       as pedido_hoy,
       coalesce(d.saldo_hoy, 0)::numeric(12, 2)                                        as saldo_hoy,
       coalesce(s.saldo_corrido, 0)::numeric(12, 2)                                    as saldo_corrido,
       greatest(0, -coalesce(d.saldo_hoy, 0))::numeric(12, 2)                          as deuda_hoy,
       greatest(0, -coalesce(s.saldo_corrido, 0))::numeric(12, 2)                      as deuda_total
from public.grupos_mayor g
left join public.saldo_mayor s on s.grupo_jid = g.grupo_jid
left join diario d on d.grupo_jid = g.grupo_jid
where g.tipo = 'cliente'
  and coalesce(g.activo, true) = true
  and g.permite_fiado = true
  and (coalesce(d.saldo_hoy, 0) < -0.5 or coalesce(s.saldo_corrido, 0) < -0.5)
order by greatest(0, -coalesce(s.saldo_corrido, 0)) desc, g.nombre asc;
