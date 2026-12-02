-- Metropolitano 2026: la cédula, el DIMEX y los teléfonos de Costa Rica con su formato.
--
-- Pedidos del dueño (28/11/2026): «que los números de teléfono nacionales sean
-- de 8 números» (el formulario ya lo pide; ahora también la base) y la cédula
-- de Costa Rica y el DIMEX con su formato.
--
-- interno.metropolitano_persona(), para quien no es de los roles simples:
-- - la cédula de Costa Rica, 9 números (1-2345-6789); el DIMEX, 11 o 12;
-- - un teléfono de Costa Rica, 8 números: el de la persona cuando viene con
--   +506 (el formulario lo manda siempre con su código), y el del responsable y
--   el de emergencia de quien es de Costa Rica (vienen sin código: si traen «+»,
--   manda el código que traen). Con otro código no se cuenta.
--
-- Solo para lo que se inscribe desde ahora: lo ya guardado no se toca.
-- Ver «Los teléfonos de Costa Rica, de 8 números» en
-- docs/decisiones/cuentas-y-formularios.md.

create or replace function interno.metropolitano_tel_cr_mal(p_tel text, p_nacional boolean)
 returns boolean
 language sql
 immutable
 set search_path to ''
as $function$
  select case
    when coalesce(btrim(p_tel), '') = '' then false
    when btrim(p_tel) like '+%' then regexp_replace(p_tel, '[^0-9]', '', 'g') like '506%' and length(regexp_replace(p_tel, '[^0-9]', '', 'g')) <> 11
    else coalesce(p_nacional, false) and length(regexp_replace(p_tel, '[^0-9]', '', 'g')) <> 8
  end;
$function$;
revoke execute on function interno.metropolitano_tel_cr_mal(text, boolean) from public, anon;

do $migracion$
declare
  cambios constant jsonb := jsonb_build_array(
    jsonb_build_array('interno.metropolitano_persona(jsonb,date,text,boolean)',
      $a$    raise exception 'Falta el número de documento.';
  end if;$a$,
      $a$    raise exception 'Falta el número de documento.';
  end if;
  -- La cédula de Costa Rica, 9 números; el DIMEX, 11 o 12 (desde el 28/11/2026).
  if not v_simple and x->>'documento_tipo' = 'cedula' and length(regexp_replace(coalesce(x->>'documento', ''), '[^0-9]', '', 'g')) <> 9 then
    raise exception 'La cédula de Costa Rica tiene 9 números (1-2345-6789).';
  end if;
  if not v_simple and x->>'documento_tipo' = 'dimex' and length(regexp_replace(coalesce(x->>'documento', ''), '[^0-9]', '', 'g')) not in (11, 12) then
    raise exception 'El DIMEX tiene 11 o 12 números.';
  end if;$a$),
    jsonb_build_array('interno.metropolitano_persona(jsonb,date,text,boolean)',
      $a$    raise exception 'Revisa el correo electrónico.';
  end if;$a$,
      $a$    raise exception 'Revisa el correo electrónico.';
  end if;
  -- Un teléfono de Costa Rica tiene 8 números (desde el 28/11/2026).
  if interno.metropolitano_tel_cr_mal(x->>'telefono', false)
     or interno.metropolitano_tel_cr_mal(x#>>'{responsable,telefono}', x->>'origen' = 'cr')
     or interno.metropolitano_tel_cr_mal(x#>>'{emergencia,telefono}', x->>'origen' = 'cr') then
    raise exception 'Un teléfono de Costa Rica tiene 8 números: revisa los teléfonos.';
  end if;$a$)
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
