-- La página de tesorería mostraba el candado a todo el mundo, administración incluida.
--
-- metropolitano_tesoreria_pagos() arma cada fila con un jsonb_build_object, y Postgres no
-- acepta más de 100 argumentos (50 campos) en una llamada. La migración 20261217190738 sumó
-- 'descuento_porcentajes' y lo pasó de 100: la función se creó sin ningún error (plpgsql no
-- revisa la consulta hasta que corre) y desde entonces contestaba 54023 a quien sí tiene
-- permiso. Aquí se parte en dos objetos unidos con ||: los mismos campos, con lugar para más.
--
-- Ver «Más de 50 campos en un jsonb_build_object» en docs/decisiones/cuentas-y-formularios.md.
do $migracion$
declare
  d text := pg_get_functiondef('public.metropolitano_tesoreria_pagos()'::regprocedure);
  viejo constant text := $a$'parqueo_usd', m.parqueo_usd,
        'comidas_usd'$a$;
begin
  if position(viejo in d) = 0 then
    raise exception 'No encontré en metropolitano_tesoreria_pagos() dónde partir el objeto.';
  end if;
  execute replace(d, viejo, $a$'parqueo_usd', m.parqueo_usd)
      || jsonb_build_object(
        'comidas_usd'$a$);
end
$migracion$;
