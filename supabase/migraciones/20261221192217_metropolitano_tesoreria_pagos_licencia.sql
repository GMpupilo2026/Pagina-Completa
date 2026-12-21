-- Tesorería: el desglose de «Qué está pagando» lee la licencia FCA, la fecha
-- de nacimiento y el menú de cada fila (pedido del dueño, 21/12/2026: «que
-- desglose todo lo que está pagando»; la página, en el PR #1845).
--
-- metropolitano_tesoreria_pagos() no traía licencia_crc, nacimiento ni menu.
-- Sin ellos, la página reconoce la licencia (₡0 o ₡5 000) y el 10 % senior
-- solo cuando su cuenta calza al céntimo con el monto guardado, y las comidas
-- salen en una sola línea. Con ellos, la licencia y el senior se leen del
-- dato y cada comida sale con su plato y sus días.
-- Se suman al segundo objeto, el que ya tiene lugar (ver «Más de 50 campos
-- en un jsonb_build_object»).
do $migracion$
declare
  d text := pg_get_functiondef('public.metropolitano_tesoreria_pagos()'::regprocedure);
  viejo constant text := $a$|| jsonb_build_object(
        'comidas_usd'$a$;
begin
  if position(viejo in d) = 0 then
    raise exception 'No encontré en metropolitano_tesoreria_pagos() el segundo objeto.';
  end if;
  if position('licencia_crc' in d) > 0 then
    raise exception 'metropolitano_tesoreria_pagos() ya trae licencia_crc.';
  end if;
  execute replace(d, viejo, $a$|| jsonb_build_object(
        'licencia_crc', m.licencia_crc, 'nacimiento', m.nacimiento, 'menu', m.menu,
        'comidas_usd'$a$);
end
$migracion$;
