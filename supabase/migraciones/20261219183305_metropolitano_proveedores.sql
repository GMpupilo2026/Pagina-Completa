-- Metropolitano 2026: los proveedores y la limpieza, cada uno con su monto,
-- para las fichas «Proveedores» y «Limpieza» de metropolitano-inscritos.html.
--
-- Pedido del dueño (19/12/2026): «agrega una ficha que se llame proveedores,
-- que podamos agregar el proveedor, lo que vende, lo que pagan por el puesto,
-- y otra de limpieza similar».
--
-- 1. metropolitano_proveedores: una fila por proveedor o por quien hace la
--    limpieza. `area` dice cuál: «proveedor» (vende en el torneo y le paga a
--    la organización por el puesto: es un ingreso) o «limpieza» (la
--    organización le paga: es un gasto). `detalle` es lo que vende o lo que
--    hace. El monto, en dólares o colones; en colones, el tipo de cambio con
--    que se pasó a dólares al anotarlo, como en metropolitano_movimientos.
--    `pagado`: si ya se pagó (el proveedor a la organización, o la
--    organización a la limpieza).
-- 2. Solo quien administra la lee y la escribe. Es dinero: va a la bitácora
--    de auditoría.
--
-- El balance de la página los suma solo: el puesto de un proveedor entra
-- como ingreso cuando está pagado, y la limpieza sale como gasto siempre (es
-- un compromiso, como los premios).
--
-- Ver «Proveedores y limpieza del Metropolitano» en
-- docs/decisiones/cuentas-y-formularios.md.

-- ------------------------------------------------------------- 1. la tabla
create table public.metropolitano_proveedores (
  id bigint generated always as identity primary key,
  area text not null check (area in ('proveedor', 'limpieza')),
  nombre text not null check (length(btrim(nombre)) between 1 and 160),
  detalle text check (detalle is null or char_length(detalle) <= 300),
  monto numeric(14, 2) not null default 0 check (monto >= 0),
  moneda text not null default 'USD' check (moneda in ('USD', 'CRC')),
  tipo_cambio numeric(10, 2) check (tipo_cambio is null or tipo_cambio > 0),
  pagado boolean not null default false,
  telefono text check (telefono is null or char_length(telefono) <= 40),
  nota text check (nota is null or char_length(nota) <= 500),
  creado_por uuid default auth.uid() references public.profiles(id) on delete set null,
  creado_en timestamptz not null default now(),
  -- En colones hace falta el tipo de cambio; en dólares, no.
  check ((moneda = 'CRC') = (tipo_cambio is not null))
);
comment on table public.metropolitano_proveedores is
  'Proveedores (pagan por su puesto: ingreso) y limpieza (se les paga: gasto) del Metropolitano 2026, en metropolitano-inscritos.html.';
comment on column public.metropolitano_proveedores.area is
  '«proveedor»: vende en el torneo y paga por el puesto (ingreso). «limpieza»: la organización le paga (gasto).';
comment on column public.metropolitano_proveedores.detalle is
  'Lo que vende el proveedor, o lo que hace quien limpia.';
comment on column public.metropolitano_proveedores.pagado is
  'Si ya se pagó: el proveedor a la organización, o la organización a quien limpia.';

-- ------------------------------------------------------------- 2. permisos y auditoría
alter table public.metropolitano_proveedores enable row level security;
create policy metropolitano_proveedores_ver on public.metropolitano_proveedores for select to authenticated
  using ((select public.soy_admin()));
create policy metropolitano_proveedores_agregar on public.metropolitano_proveedores for insert to authenticated
  with check ((select public.soy_admin()));
create policy metropolitano_proveedores_cambiar on public.metropolitano_proveedores for update to authenticated
  using ((select public.soy_admin())) with check ((select public.soy_admin()));
create policy metropolitano_proveedores_borrar on public.metropolitano_proveedores for delete to authenticated
  using ((select public.soy_admin()));
revoke all on public.metropolitano_proveedores from anon;

create trigger auditar after insert or delete or update on public.metropolitano_proveedores
  for each row execute function interno.auditar();
