-- Metropolitano 2026: tesorería recibe las placas del parqueo.
--
-- Pedido del dueño (29/11/2026): «que en el Excel también salgan las placas».
-- El Excel de pagos de metropolitano-tesoreria.html ya trae el monto y los
-- días de parqueo; con las placas (la primera y la segunda, que comparten un
-- espacio), tesorería coteja el parqueo completo sin pedir la lista de
-- administración. metropolitano_tesoreria_pagos() devuelve placa y placa2.
--
-- Ver «La página de tesorería» en docs/decisiones/cuentas-y-formularios.md.
do $migracion$
declare
  f constant text := 'public.metropolitano_tesoreria_pagos()';
  a constant text := $a$'parqueo_dias', m.parqueo_dias,$a$;
  b constant text := $a$'parqueo_dias', m.parqueo_dias, 'placa', m.placa, 'placa2', m.placa2,$a$;
  d text := pg_get_functiondef(f::regprocedure);
begin
  if position(a in d) = 0 then
    raise exception 'No encontré en % el texto «%»', f, a;
  end if;
  execute replace(d, a, b);
end
$migracion$;
