-- El albergue del Metropolitano 2026 recibe desde la noche del 25 de diciembre
-- (lo decidió el dueño el 27/11, el mismo día de la migración
-- 20261127191452_metropolitano_albergue_oficio, que lo había puesto desde el
-- 26). Las instalaciones son de la organización desde el 24/12 a las 8:00. La
-- salida sigue a más tardar el 3 de enero y la alimentación, desde el 26.
--
-- Igual que la anterior: se reemplazan solo esas fechas en las funciones que
-- ya existen, y cada reemplazo tiene que encontrar su texto.
--
-- Ver «El oficio del INS Estadio» en docs/decisiones/cuentas-y-formularios.md.

do $migracion$
declare
  cambios constant jsonb := jsonb_build_array(
    jsonb_build_array('interno.metropolitano_persona(jsonb,date,text,boolean)',
      $a$(x->>'hospedaje_desde')::date < date '2026-12-26'$a$,
      $a$(x->>'hospedaje_desde')::date < date '2026-12-25'$a$),
    jsonb_build_array('interno.metropolitano_persona(jsonb,date,text,boolean)',
      $a$el albergue es desde el 26 de diciembre, con la salida a más tardar el 3 de enero.$a$,
      $a$el albergue es desde el 25 de diciembre, con la salida a más tardar el 3 de enero.$a$),
    jsonb_build_array('public.metropolitano_corregir(text,jsonb)',
      $a$v_desde < date '2026-12-26' or v_hasta > date '2027-01-03' then$a$,
      $a$v_desde < date '2026-12-25' or v_hasta > date '2027-01-03' then$a$),
    jsonb_build_array('public.metropolitano_corregir(text,jsonb)',
      $a$el albergue es desde el 26 de diciembre, con la salida a más tardar el 3 de enero.$a$,
      $a$el albergue es desde el 25 de diciembre, con la salida a más tardar el 3 de enero.$a$),
    jsonb_build_array('interno.metropolitano_noches()',
      $a$generate_series(date '2026-12-26', date '2027-01-02', interval '1 day')$a$,
      $a$generate_series(date '2026-12-25', date '2027-01-02', interval '1 day')$a$),
    jsonb_build_array('public.metropolitano_hospedaje_ver()',
      $a$o.noche between date '2026-12-26' and date '2026-12-29'$a$,
      $a$o.noche between date '2026-12-25' and date '2026-12-29'$a$)
  );
  c jsonb;
  defs jsonb := '{}';
  f text;
  d text;
begin
  for c in select * from jsonb_array_elements(cambios) loop
    f := c->>0;
    d := coalesce(defs->>f, pg_get_functiondef(f::regprocedure));
    if position(c->>1 in d) = 0 then
      raise exception 'No encontré en % el texto «%»', f, c->>1;
    end if;
    defs := defs || jsonb_build_object(f, replace(d, c->>1, c->>2));
  end loop;
  for f, d in select key, value from jsonb_each_text(defs) loop
    execute d;
  end loop;
end
$migracion$;
