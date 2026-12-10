-- MAYOR: GRUPOS DE PROVEEDORES (10/12/2026, pedido de Kelvin). Se corre UNA vez en Supabase (SQL Editor).
--
-- Algunos grupos de grupos_mayor no son de clientes sino de PROVEEDORES (les pagamos o nos pagan de otra forma). Esos grupos
-- NO llevan saldo: el bot no les anota pagos ni pedidos en movimientos_mayor, sus fotos no se tratan como el pago de un
-- cliente (ni Captures USDT ni sticker) y no salen en "Saldos a favor al cierre" ni en "Fiados pendientes".
-- Para marcar uno: Table Editor -> grupos_mayor -> proveedor = true.

alter table public.grupos_mayor add column if not exists proveedor boolean not null default false;

comment on column public.grupos_mayor.proveedor is
  'true = grupo de un PROVEEDOR: no lleva saldo (sin movimientos_mayor, sin Captures, fuera de los avisos de saldo).';
