-- El hospedaje y las comidas del Metropolitano 2026, al oficio oficial del
-- INS Estadio (ENCR-GG-377-2026, 23/11/2026, con el aval del ICODER
-- ICODER-DN-2699-11-2026): el albergue «del 26 al 31 de diciembre», para
-- 370 personas (110 mujeres y 260 hombres). Las instalaciones se entregan el
-- 24/12 a las 8:00 y se devuelven a más tardar el 4/01/27 a las 8:00; el
-- horario del torneo es del 26 al 30, de 8:00 a 19:00.
--
-- Antes el hospedaje se podía pedir del 20 de diciembre al 3 de enero. Ahora
-- la llegada es desde el 26 (el oficio) y la salida, a más tardar el 3 de
-- enero: el dueño decidió el 27/11 usar el albergue hasta el 3, dentro del
-- plazo de devolución del 4 a las 8:00 (el oficio dice «Albergue del 26 al
-- 31»; queda por confirmar con el Estadio). La alimentación, del 26 al 3; las
-- camas por noche se cuentan de la noche del 26 a la del 2.
--
-- Se cambian solo las fechas de cinco funciones que ya existen: se toma su
-- definición de la base y se reemplaza cada fecha (cada reemplazo tiene que
-- encontrar su texto, o la migración falla). Así no se copia a mano el resto
-- de cada función, que no cambia.
--
-- El tope de camas (metropolitano_hospedaje.camas) queda en 370, el cupo del
-- oficio. El parqueo (165 espacios) lo configura administración con su precio.
--
-- Ver «El oficio del INS Estadio» en docs/decisiones/cuentas-y-formularios.md.

do $migracion$
declare
  cambios constant jsonb := jsonb_build_array(
    jsonb_build_array('interno.metropolitano_persona(jsonb,date,text,boolean)',
      $a$(x->>'hospedaje_desde')::date < date '2026-12-20' or (x->>'hospedaje_hasta')::date > date '2027-01-03'$a$,
      $a$(x->>'hospedaje_desde')::date < date '2026-12-26' or (x->>'hospedaje_hasta')::date > date '2027-01-03'$a$),
    jsonb_build_array('interno.metropolitano_persona(jsonb,date,text,boolean)',
      $a$entre el 20 de diciembre y el 3 de enero, y la salida después de la llegada.$a$,
      $a$el albergue es desde el 26 de diciembre, con la salida a más tardar el 3 de enero.$a$),
    jsonb_build_array('interno.metropolitano_persona(jsonb,date,text,boolean)',
      $a$(x->>'comidas_desde')::date < date '2026-12-20' or (x->>'comidas_hasta')::date > date '2027-01-03'$a$,
      $a$(x->>'comidas_desde')::date < date '2026-12-26' or (x->>'comidas_hasta')::date > date '2027-01-03'$a$),
    jsonb_build_array('public.metropolitano_corregir(text,jsonb)',
      $a$v_desde < date '2026-12-20' or v_hasta > date '2027-01-03' then$a$,
      $a$v_desde < date '2026-12-26' or v_hasta > date '2027-01-03' then$a$),
    jsonb_build_array('public.metropolitano_corregir(text,jsonb)',
      $a$entre el 20 de diciembre y el 3 de enero, y la salida después de la llegada.$a$,
      $a$el albergue es desde el 26 de diciembre, con la salida a más tardar el 3 de enero.$a$),
    jsonb_build_array('public.metropolitano_corregir(text,jsonb)',
      $a$v_cdesde < date '2026-12-20' or v_chasta > date '2027-01-03'$a$,
      $a$v_cdesde < date '2026-12-26' or v_chasta > date '2027-01-03'$a$),
    jsonb_build_array('interno.metropolitano_tal_vez(jsonb)',
      $a$v_desde < date '2026-12-20' or v_hasta > date '2027-01-03'$a$,
      $a$v_desde < date '2026-12-26' or v_hasta > date '2027-01-03'$a$),
    jsonb_build_array('interno.metropolitano_noches()',
      $a$generate_series(date '2026-12-20', date '2027-01-02', interval '1 day')$a$,
      $a$generate_series(date '2026-12-26', date '2027-01-02', interval '1 day')$a$),
    jsonb_build_array('public.metropolitano_hospedaje_ver()',
      $a$o.noche between date '2026-12-25' and date '2026-12-29'$a$,
      $a$o.noche between date '2026-12-26' and date '2026-12-29'$a$)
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

update public.metropolitano_hospedaje set camas = 370, actualizado = now() where id;
