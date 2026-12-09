-- HISTORIAL DE ACTUALIZACIONES DE TASAS (09/12/2026, pedido de Kelvin).
-- Se corre UNA vez en Supabase (SQL Editor).
--
-- Cada vez que el bot de Telegram ("Tasas de Proveedores") confirma y actualiza tasas en Google Sheets,
-- inserta aqui una fila por pais con:
--   - Fecha y hora exacta de Ecuador (dia + hora_ec)
--   - Tasas del proveedor (envio_anterior -> envio_nuevo, recibo_anterior -> recibo_nuevo)
--   - Tasas publicas resultantes: Detal, Detal VIP, Mayor por cuenta, Mayor RST y Mayor $1,000+
--   - Proveedor, quien confirmo y fuente.

create table if not exists public.historial_tasas (
  id                bigserial      primary key,
  creado            timestamptz    not null default now(),
  dia               date           not null,
  hora_ec           text           not null,
  pais              text           not null,
  envio_anterior    numeric(12, 4),
  envio_nuevo       numeric(12, 4),
  recibo_anterior   numeric(12, 4),
  recibo_nuevo      numeric(12, 4),
  tasa_detal        numeric(12, 4),
  tasa_detal_vip    numeric(12, 4),
  tasa_mayor_cuenta numeric(12, 4),
  tasa_mayor_rst    numeric(12, 4),
  tasa_mayor_1000   numeric(12, 4),
  proveedor         text,
  actualizado_por   text,
  fuente            text           not null default 'telegram_tasas'
);

create index if not exists historial_tasas_dia_idx  on public.historial_tasas (dia desc, creado desc);
create index if not exists historial_tasas_pais_idx on public.historial_tasas (pais, creado desc);

alter table public.historial_tasas enable row level security;
