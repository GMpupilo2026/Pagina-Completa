-- Metropolitano 2026: los patrocinadores, en la misma tabla que los
-- proveedores y la limpieza, para la ficha «Patrocinadores» de
-- metropolitano-inscritos.html.
--
-- Pedido del dueño (19/12/2026): «agrega una ficha de patrocinadores igual
-- que proveedores».
--
-- Un patrocinador aporta dinero a la organización: es un ingreso, como el
-- puesto de un proveedor, y entra al balance cuando está pagado. `detalle` es
-- lo que da a cambio la organización o lo que aporta (logo en la camiseta,
-- premios en especie…). Un aporte en especie, sin dinero, se anota con monto
-- 0: la tabla ya lo permite.
--
-- Solo cambia la lista de áreas; las políticas (solo administración) y la
-- auditoría siguen como estaban.
--
-- Ver «Proveedores y limpieza del Metropolitano» en
-- docs/decisiones/cuentas-y-formularios.md.

alter table public.metropolitano_proveedores drop constraint metropolitano_proveedores_area_check;
alter table public.metropolitano_proveedores add constraint metropolitano_proveedores_area_check
  check (area in ('proveedor', 'limpieza', 'patrocinador'));

comment on table public.metropolitano_proveedores is
  'Proveedores (pagan por su puesto: ingreso), patrocinadores (aportan: ingreso) y limpieza (se les paga: gasto) del Metropolitano 2026, en metropolitano-inscritos.html.';
comment on column public.metropolitano_proveedores.area is
  '«proveedor»: vende en el torneo y paga por el puesto (ingreso). «patrocinador»: aporta a la organización (ingreso). «limpieza»: la organización le paga (gasto).';
comment on column public.metropolitano_proveedores.detalle is
  'Lo que vende el proveedor, lo que aporta el patrocinador o lo que hace quien limpia.';
comment on column public.metropolitano_proveedores.pagado is
  'Si ya se pagó: el proveedor o el patrocinador a la organización, o la organización a quien limpia.';
