-- Metropolitano 2026: la foto del pasaporte del titulado de afuera deja de ser obligatoria.
--
-- Pedido del dueño (30/11/2026): a algunos invitados (los GM de Cuba, sobre
-- todo) se les piden los datos por WhatsApp y se los inscribe a mano, sin la
-- foto del pasaporte. «Quita el requisito del pasaporte.»
--
-- - metropolitano_inscribir(): ya no rechaza al GM, IM o WGM de otro país sin
--   la foto del pasaporte. Si la manda, se sigue comprobando que esté de verdad
--   en el bucket (con la misma forma de ruta), para que no se guarde cualquier
--   texto; sin ella, la columna queda en NULL (no en '').
-- - El vuelo, el tiquete (si llega en avión o en bus), la foto tamaño
--   pasaporte y el contacto se siguen pidiendo como antes.
--
-- Ver «Los titulados: hospedaje y alimentación de la organización» en
-- docs/decisiones/cuentas-y-formularios.md.

do $migracion$
declare
  cambios constant jsonb := jsonb_build_array(
    jsonb_build_array('public.metropolitano_inscribir(jsonb)',
      $a$      if coalesce(x->>'pasaporte', '') !~ '^documento/[a-z0-9-]{8,64}/[A-Za-z0-9._-]{1,70}\.(jpg|png|webp|pdf)$'
         or not exists (select 1 from storage.objects o where o.bucket_id = 'metropolitano-2026' and o.name = x->>'pasaporte') then
        return jsonb_build_object('ok', false, 'persona', i, 'error', quien || 'falta la foto del pasaporte.');
      end if;$a$,
      $a$      -- La foto del pasaporte es opcional (desde el 30/11/2026); si viene, tiene que estar subida.
      if coalesce(x->>'pasaporte', '') <> ''
         and (x->>'pasaporte' !~ '^documento/[a-z0-9-]{8,64}/[A-Za-z0-9._-]{1,70}\.(jpg|png|webp|pdf)$'
              or not exists (select 1 from storage.objects o where o.bucket_id = 'metropolitano-2026' and o.name = x->>'pasaporte')) then
        return jsonb_build_object('ok', false, 'persona', i, 'error', quien || 'la foto del pasaporte no se subió bien: vuelve a elegirla o quítala.');
      end if;$a$),
    jsonb_build_array('public.metropolitano_inscribir(jsonb)',
      $a$then x->>'pasaporte' end,$a$,
      $a$then nullif(x->>'pasaporte', '') end,$a$),
    jsonb_build_array('public.metropolitano_inscribir(jsonb)',
      $a$    -- país, además el número de vuelo, la foto del tiquete y del pasaporte, y$a$,
      $a$    -- país, además el número de vuelo, la foto del tiquete (la del pasaporte, opcional), y$a$)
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
