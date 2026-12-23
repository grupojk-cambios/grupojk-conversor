-- HISTORIAL DE TASAS: las tasas cobradas al RECIBIR (23/12/2026, pedido de Kelvin).
-- Se corre UNA vez en Supabase (SQL Editor), ANTES de activar el workflow "Historial de tasas".
-- Solo agrega dos columnas vacias: no toca lo que ya esta guardado. Van como en la hoja: cuanto de esa moneda es 1$.
alter table public.historial_tasas add column if not exists tasa_recibo_detal numeric(12, 4);
alter table public.historial_tasas add column if not exists tasa_recibo_mayor numeric(12, 4);
