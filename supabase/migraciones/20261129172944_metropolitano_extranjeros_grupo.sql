-- Metropolitano 2026: quien viene de otro país en un grupo no da documento, correo ni teléfono.
--
-- Pedido del dueño (29/11/2026): «a los de otro país, a los jugadores que
-- agrega [el delegado], eliminar el colocar lo de documento de identidad,
-- número de documento, correo electrónico, teléfono, ya que el responsable de
-- ellos para todo será el delegado». (Y quitar «País donde vive», que el
-- formulario ahora toma de la nacionalidad: no toca la base.)
--
-- - interno.metropolitano_persona(): el documento deja de ser obligatorio
--   para quien viene de otro país y no es la primera persona del envío (en un
--   grupo, la primera es el delegado; el correo de los demás ya era opcional).
-- - metropolitano_inscribir(): el titulado invitado de otro país que viene en
--   un grupo tampoco tiene que dar su correo y su teléfono para coordinar el
--   viaje: lo coordina el delegado. Su vuelo, su tiquete y su pasaporte se
--   siguen pidiendo.
--
-- Ver «Los de otro país en un grupo» en docs/decisiones/cuentas-y-formularios.md.

do $migracion$
declare
  cambios constant jsonb := jsonb_build_array(
    jsonb_build_array('interno.metropolitano_persona(jsonb,date,text,boolean)',
      $a$  if btrim(coalesce(x->>'documento', '')) = '' and v_rol <> 'parqueo' then$a$,
      $a$  -- Quien viene de otro país en un grupo, sin ser el delegado, tampoco: responde el delegado (desde el 29/11/2026).
  if btrim(coalesce(x->>'documento', '')) = '' and v_rol <> 'parqueo' and not (not p_correo_obligatorio and x->>'origen' = 'fuera') then$a$),
    jsonb_build_array('public.metropolitano_inscribir(jsonb)',
      $a$      if coalesce(r->>'correo', '') = '' or length(regexp_replace(coalesce(x->>'telefono', ''), '[^0-9]', '', 'g')) < 7 then$a$,
      $a$      -- En un grupo, el viaje del titulado lo coordina el delegado (desde el 29/11/2026).
      if (i = 1 or not v_grupo_modo) and (coalesce(r->>'correo', '') = '' or length(regexp_replace(coalesce(x->>'telefono', ''), '[^0-9]', '', 'g')) < 7) then$a$)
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
