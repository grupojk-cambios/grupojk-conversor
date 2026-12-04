-- ============================================================================
--  GASTOS EN EL CORTE (Kelvin, 03/12: "en gastos que reste los gastos")
-- ============================================================================
--  En el grupo COBROS el cobrador anota sus gastos con el signo menos: "-11$ / Monedas carro y Parqueo".
--  El bot ahora los anota en vigilancia_rst_mayor con el monto en NEGATIVO ("COBROS -11$ (...)"), y el corte
--  los resta. Para eso, la funcion que lee el monto del resumen tiene que aceptar el "-" (antes leia "11").
--
--  Correr UNA vez en Supabase (SQL Editor). No borra nada: solo cambia la funcion monto_de_resumen.
--  Lo demas (vistas de caja y del corte) usa esta misma funcion, asi que los gastos se restan solos.
-- ============================================================================

create or replace function public.monto_de_resumen(t text) returns numeric language sql immutable as $$
  select nullif(substring(coalesce(t, '') from '(-?[0-9]+(?:\.[0-9]+)?)\s*\$'), '')::numeric
$$;

-- Para revisar: debe salir 200, -11 y 300.
select public.monto_de_resumen('PICHINCHA 200$')                          as rst,
       public.monto_de_resumen('COBROS -11$ (-11$ / Monedas carro)')      as gasto,
       public.monto_de_resumen('COBROS 300$ (300$ / Eduardo)')            as cobro;
