-- Metropolitano 2026: el jugador con ID FIDE no da documento, también si se
-- inscribe solo.
--
-- Pedido del dueño (7/12/2026): «no pedir el número de documento», y al
-- preguntarle a quién: «a quien tiene ID FIDE». Con el ID FIDE la persona ya
-- queda identificada (y un ID no se inscribe dos veces: lo garantiza su índice
-- único). Hasta ahora eso valía solo para el jugador de un grupo que no es el
-- delegado (20261205034551).
--
-- - interno.metropolitano_persona(): el documento deja de ser obligatorio para
--   el JUGADOR con ID FIDE que no es el delegado (`es_delegado`, que el
--   formulario manda en cada persona), sea en una inscripción de una persona o
--   en un grupo. Se sigue pidiendo a quien no tiene ID FIDE (la FCA lo necesita
--   para tramitárselo), al delegado, al entrenador, al árbitro y al
--   acompañante. Lo de quien viene de otro país en un grupo no cambia.
-- - El formato de la cédula y del DIMEX se revisa solo si viene el tipo: sin
--   documento, el formulario manda el tipo vacío.
--
-- Ver «Sin documento a quien tiene ID FIDE, y el ID FIDE primero» en
-- docs/decisiones/cuentas-y-formularios.md.

do $migracion$
declare
  cambios constant jsonb := jsonb_build_array(
    jsonb_build_array('interno.metropolitano_persona(jsonb,date,text,boolean)',
      $a$  if btrim(coalesce(x->>'documento', '')) = '' and v_rol <> 'parqueo' and not (not p_correo_obligatorio and (x->>'origen' = 'fuera' or (v_rol = 'jugador' and v_fide is not null))) then$a$,
      $a$  -- El jugador con ID FIDE que no es el delegado tampoco, también si se inscribe solo (desde el 7/12/2026).
  if btrim(coalesce(x->>'documento', '')) = '' and v_rol <> 'parqueo'
     and not (not p_correo_obligatorio and x->>'origen' = 'fuera')
     and not (v_rol = 'jugador' and v_fide is not null and not coalesce((x->>'es_delegado')::boolean, false)) then$a$)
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
