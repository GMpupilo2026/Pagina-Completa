-- Metropolitano 2026: los gastos y los ingresos que se anotan a mano, para el
-- balance de metropolitano-inscritos.html.
--
-- Pedido del dueño (10/12/2026): «hacerme una suma total de los ingresos y de
-- los gastos para saber cuándo las inscripciones van cubriendo todo y cuánto
-- falta; poder agregar manual gastos e ingresos».
--
-- La página suma sola lo que ya sabe: lo cobrado y verificado de las
-- inscripciones (ingreso) y los premios de los cuatro torneos (gasto). Lo
-- demás —el albergue, la comida, los árbitros, un patrocinio— entra aquí.
--
-- 1. metropolitano_movimientos: tipo (ingreso o gasto), concepto, monto, la
--    moneda en que se pagó y, en colones, el tipo de cambio con que se pasó a
--    dólares al anotarlo (para que el balance no cambie con el dólar del día).
-- 2. Solo quien administra la lee y la escribe (la página es de
--    administración). Es dinero: va a la bitácora de auditoría.
--
-- Ver «El balance del Metropolitano» en docs/decisiones/cuentas-y-formularios.md.

-- ------------------------------------------------------------- 1. la tabla
create table public.metropolitano_movimientos (
  id bigint generated always as identity primary key,
  tipo text not null check (tipo in ('ingreso', 'gasto')),
  concepto text not null check (length(btrim(concepto)) between 1 and 200),
  monto numeric(14, 2) not null check (monto > 0),
  moneda text not null default 'USD' check (moneda in ('USD', 'CRC')),
  tipo_cambio numeric(10, 2) check (tipo_cambio is null or tipo_cambio > 0),
  fecha date not null default ((now() at time zone 'America/Costa_Rica')::date),
  nota text check (nota is null or char_length(nota) <= 500),
  creado_por uuid default auth.uid() references public.profiles(id) on delete set null,
  creado_en timestamptz not null default now(),
  -- En colones hace falta el tipo de cambio; en dólares, no.
  check ((moneda = 'CRC') = (tipo_cambio is not null))
);
comment on table public.metropolitano_movimientos is
  'Gastos e ingresos del Metropolitano 2026 anotados a mano (metropolitano-inscritos.html, el balance).';

-- ------------------------------------------------------------- 2. permisos y auditoría
alter table public.metropolitano_movimientos enable row level security;
create policy metropolitano_movimientos_ver on public.metropolitano_movimientos for select to authenticated
  using ((select public.soy_admin()));
create policy metropolitano_movimientos_agregar on public.metropolitano_movimientos for insert to authenticated
  with check ((select public.soy_admin()));
create policy metropolitano_movimientos_cambiar on public.metropolitano_movimientos for update to authenticated
  using ((select public.soy_admin())) with check ((select public.soy_admin()));
create policy metropolitano_movimientos_borrar on public.metropolitano_movimientos for delete to authenticated
  using ((select public.soy_admin()));
revoke all on public.metropolitano_movimientos from anon;

create trigger auditar after insert or delete or update on public.metropolitano_movimientos
  for each row execute function interno.auditar();
