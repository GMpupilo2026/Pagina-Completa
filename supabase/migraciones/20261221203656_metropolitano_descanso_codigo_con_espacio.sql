-- El descanso pedido del Metropolitano: el código se acepta también con un
-- espacio («MET 0123»), como se dicta en voz alta o lo corrige el teclado del
-- celular. Ver «El descanso pedido» en docs/decisiones/cuentas-y-formularios.md.
create or replace function interno.metropolitano_codigo_num(p_codigo text)
returns int
language sql
immutable
set search_path = ''
as $$
  select case when upper(btrim(coalesce(p_codigo, ''))) ~ '^(MET[-\s]*)?[0-9]{1,6}$'
              then regexp_replace(p_codigo, '[^0-9]', '', 'g')::int end;
$$;
revoke execute on function interno.metropolitano_codigo_num(text) from public, anon, authenticated;

do $$
declare
  v_def text;
  v_fn regprocedure;
begin
  foreach v_fn in array array[
    'public.metropolitano_descanso_pedir(text, date, text, int[], text, boolean)'::regprocedure,
    'public.metropolitano_descanso_anotar(text, int, text)'::regprocedure] loop
    v_def := pg_get_functiondef(v_fn);
    v_def := replace(v_def, $r$upper(btrim(coalesce(p_codigo, ''))) !~ '^(MET-?)?[0-9]{1,6}$'$r$,
                            $r$interno.metropolitano_codigo_num(p_codigo) is null$r$);
    if position('metropolitano_codigo_num' in v_def) = 0 then
      raise exception 'no se encontró la validación del código en %', v_fn;
    end if;
    execute v_def;
  end loop;
end $$;
