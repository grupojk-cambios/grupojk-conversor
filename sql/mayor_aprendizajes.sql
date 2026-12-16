-- MAYOR: lo que Kelvin le ENSENA al bot (16/12/2026, pedido de Kelvin).
-- Kelvin cita en "Notificaciones Clientes" un aviso del bot del mayor y escribe lo que el bot debe saber
-- ("este cliente paga con RST", "eso era un pago", "esto no es pedido"...). El workflow "Mayor: aprender de avisos"
-- lo guarda aqui, aplica lo sencillo (la forma de pago del cliente) y le contesta en el grupo.
-- La revision diaria lee lo 'pendiente' y lo convierte en arreglos (con pruebas y el OK de Kelvin).
-- Se corre UNA vez en Supabase, proyecto "Cambios JK app" (SQL Editor -> pegar -> Run).

create table if not exists public.aprendizajes_mayor (
  id            bigserial   primary key,
  creado_en     timestamptz not null default now(),
  autor         text        not null default 'kelvin',
  tipo          text        not null check (tipo in ('forma_pago', 'correccion', 'arreglo', 'nota', 'sin_clasificar')),
  instruccion   text        not null,                  -- lo que escribio Kelvin, tal cual
  resumen       text,                                  -- lo que entendio la IA, en una frase
  forma_pago    text        check (forma_pago in ('rst', 'cuenta')),
  grupo_jid     text,                                  -- el grupo del aviso citado (cliente o banco)
  grupo_nombre  text,
  grupo_tipo    text,
  fila_id       bigint,                                -- la fila de transacciones_mayor_por_whatsapp del aviso
  aviso_etapa   text,
  aviso_texto   text,                                  -- el aviso que cito Kelvin (los primeros 500 caracteres)
  aviso_id      text,                                  -- id de WhatsApp del aviso citado
  mensaje_id    text,                                  -- id de WhatsApp del mensaje de Kelvin
  estado        text        not null default 'pendiente' check (estado in ('pendiente', 'aplicado', 'hecho', 'descartado')),
  atendido_en   timestamptz,
  nota_revision text                                   -- que se hizo con esto (lo llena la revision)
);

comment on table public.aprendizajes_mayor is
  'Lo que Kelvin le ensena al bot del mayor citando sus avisos. aplicado = el bot ya lo uso (forma de pago); pendiente = para la revision diaria; hecho / descartado = ya se atendio.';

create index if not exists aprendizajes_mayor_estado_idx on public.aprendizajes_mayor (estado, creado_en);

alter table public.aprendizajes_mayor enable row level security;
