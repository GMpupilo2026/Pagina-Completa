-- Metropolitano 2026: las horas y el pago por hora de cada persona de
-- «Limpieza, control y orden», en metropolitano-inscritos.html.
--
-- Pedido del dueño (23/12/2026): «que se llame limpieza y control y orden» y
-- «que se puedan modificar las horas y a cada uno ponerle cuanto va a ganar
-- por hora».
--
-- 1. tarifa_hora: lo que gana por hora, en la moneda de la fila. Sin tarifa,
--    el monto se pone a mano, como antes.
-- 2. turnos: una lista con un objeto por día,
--    {dia, de, a, puesto, almuerzo}: el día («2026-12-26»), la hora de
--    entrada y de salida («08:00», «17:00», hora de Costa Rica; las dos en
--    null si todavía no se sabe), el puesto (entrada, limpieza, apoyo o
--    control) y si ese día lleva almuerzo.
--
-- Con tarifa, la página guarda en `monto` las horas por la tarifa, en el
-- mismo cambio que los turnos. El rol del personal se arma de los turnos: ya
-- no está escrito en el código.
--
-- Las políticas (solo administración) y la auditoría siguen como estaban.
--
-- Ver «Las horas y el pago por hora» en
-- docs/decisiones/cuentas-y-formularios.md.

alter table public.metropolitano_proveedores
  add column tarifa_hora numeric(10, 2) check (tarifa_hora is null or tarifa_hora >= 0),
  add column turnos jsonb not null default '[]'::jsonb check (jsonb_typeof(turnos) = 'array');

comment on column public.metropolitano_proveedores.tarifa_hora is
  'Lo que gana por hora, en la moneda de la fila (solo limpieza, control y orden). Null: el monto se puso a mano.';
comment on column public.metropolitano_proveedores.turnos is
  'Un objeto por día: {dia, de, a, puesto (entrada, limpieza, apoyo, control), almuerzo}. Horas de Costa Rica; de y a en null si faltan por definir.';
