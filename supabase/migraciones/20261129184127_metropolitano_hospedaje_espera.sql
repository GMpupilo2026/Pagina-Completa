-- Metropolitano 2026: la lista de espera del hospedaje.
--
-- Pedido del dueño (29/11/2026): «cupos a la vista» y, cuando se llene, una
-- lista de espera en vez de un simple «no». Cuando las noches del torneo ya no
-- tienen camas, el formulario no ofrece el hospedaje; ahora ofrece «Anotarme
-- en la lista de espera» y la organización ve quiénes la piden (para
-- escribirles si se libera una cama). No aparta ninguna cama: no entra en
-- interno.metropolitano_noches().
--
-- - metropolitano_inscripciones.hospedaje_espera (boolean, falso por omisión).
-- - metropolitano_inscribir(): lo guarda, solo para quien no pide hospedaje.
--
-- Ver «Los cupos a la vista y la lista de espera» en docs/decisiones/cuentas-y-formularios.md.

alter table public.metropolitano_inscripciones
  add column hospedaje_espera boolean not null default false;

comment on column public.metropolitano_inscripciones.hospedaje_espera is
  'Pidió la lista de espera del hospedaje porque estaba lleno (no aparta cama).';

do $migracion$
declare
  cambios constant jsonb := jsonb_build_array(
    jsonb_build_array('public.metropolitano_inscribir(jsonb)',
      $a$insert into public.metropolitano_inscripciones (
        iva_usd,$a$,
      $a$insert into public.metropolitano_inscripciones (
        hospedaje_espera, iva_usd,$a$),
    jsonb_build_array('public.metropolitano_inscribir(jsonb)',
      $a$      values (
        v_iva, true, v_version,$a$,
      $a$      values (
        -- La lista de espera del hospedaje (desde el 29/11/2026): solo quien no se hospeda.
        not coalesce((r->>'hospedaje')::boolean, false) and coalesce((x->>'hospedaje_espera')::boolean, false),
        v_iva, true, v_version,$a$)
  );
  c jsonb;
  defs jsonb := '{}';
  f text;
  d text;
begin
  for c in select * from jsonb_array_elements(cambios) loop
    f := c->>0;
    d := coalesce(defs->>f, pg_get_functiondef(f::regprocedure));
    if (length(d) - length(replace(d, c->>1, ''))) / length(c->>1) <> 1 then
      raise exception 'En % el texto «%» no está una sola vez', f, c->>1;
    end if;
    defs := defs || jsonb_build_object(f, replace(d, c->>1, c->>2));
  end loop;
  for f, d in select key, value from jsonb_each_text(defs) loop
    execute d;
  end loop;
end
$migracion$;
