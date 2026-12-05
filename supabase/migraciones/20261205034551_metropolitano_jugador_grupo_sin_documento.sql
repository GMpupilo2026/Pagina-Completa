-- Metropolitano 2026: el jugador de un grupo con ID FIDE no da documento.
--
-- Pedido del dueño (5/12/2026): «para el jugador en grupal, eliminar el tema
-- de nacionalidad, documento de identidad, ya que son cosas que carga FIDE».
-- Con el ID FIDE la persona queda identificada (FIDE trae su nombre, su
-- federación y su año de nacimiento), y de lo demás responde el delegado, como
-- ya pasaba con quien viene de otro país en un grupo (29/11/2026).
--
-- - interno.metropolitano_persona(): el documento deja de ser obligatorio
--   también para el JUGADOR con ID FIDE que no es la primera persona del envío
--   (en un grupo, la primera es el delegado). Sin ID FIDE se sigue pidiendo:
--   la FCA lo necesita para tramitarle el ID.
-- - La nacionalidad no la valida la base: no se toca.
--
-- Ver «El jugador de un grupo con ID FIDE: sin nacionalidad ni documento» en
-- docs/decisiones/cuentas-y-formularios.md.

do $migracion$
declare
  cambios constant jsonb := jsonb_build_array(
    jsonb_build_array('interno.metropolitano_persona(jsonb,date,text,boolean)',
      $a$  if btrim(coalesce(x->>'documento', '')) = '' and v_rol <> 'parqueo' and not (not p_correo_obligatorio and x->>'origen' = 'fuera') then$a$,
      $a$  -- El jugador de un grupo con ID FIDE tampoco: lo identifica FIDE y responde el delegado (desde el 5/12/2026).
  if btrim(coalesce(x->>'documento', '')) = '' and v_rol <> 'parqueo' and not (not p_correo_obligatorio and (x->>'origen' = 'fuera' or (v_rol = 'jugador' and v_fide is not null))) then$a$)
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
