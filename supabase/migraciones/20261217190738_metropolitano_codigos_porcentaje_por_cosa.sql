-- Metropolitano 2026: un código de descuento con un porcentaje distinto para
-- cada cosa que cubre (pedido del dueño, 17/12/2026: «que al generar el código
-- me permita agregar varias cosas y al cargarlo aplique a todo»; por ejemplo,
-- 30 % en la inscripción y 100 % en el parqueo, en el MISMO código).
--
-- Hasta hoy un código tenía UN porcentaje (`porcentaje`) y la lista de lo que
-- cubre (`aplica`). Ahora:
--
-- 1. metropolitano_codigos.porcentajes (jsonb): el porcentaje de cada cosa,
--    {"inscripcion": 30, "parqueo": 100}. Los códigos que ya existían quedan
--    con su porcentaje en cada cosa de `aplica` (el mismo descuento de antes).
--    `aplica` y `porcentaje` se siguen guardando para lo que ya los lee (las
--    listas, la tesorería, el Drive): `aplica` son las cosas de `porcentajes` y
--    `porcentaje` el mayor. Un check lo garantiza, no un if.
-- 2. metropolitano_codigos_crear(p_porcentajes, p_cantidad, p_nota): genera
--    códigos con un porcentaje por cosa. La forma vieja (un porcentaje y la
--    lista) sigue sirviendo: arma el jsonb y llama a la nueva.
-- 3. metropolitano_codigo_ver() devuelve también `porcentajes`.
-- 4. metropolitano_inscribir() baja en cada cosa SU porcentaje (cada una
--    redondeada a céntimos, como js/metropolitano-reglas.js, precio) y guarda
--    lo que usó en metropolitano_inscripciones.descuento_porcentajes (el acta).
-- 5. interno.metropolitano_torneos_cambio() usa el porcentaje de la
--    inscripción, no el mayor del código.
-- 6. metropolitano_tesoreria_pagos() devuelve `descuento_porcentajes`.
--
-- Ver «Un porcentaje para cada cosa en el mismo código» en
-- docs/decisiones/cuentas-y-formularios.md.

-- ¿El jsonb de porcentajes cuadra con `aplica` y `porcentaje`? Cada cosa es una
-- de las tres, cada valor un entero de 1 a 100, las cosas son las de `aplica`
-- y el mayor es `porcentaje`.
create or replace function interno.metropolitano_porcentajes_ok(p jsonb, a text[], pct int)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(
    jsonb_typeof(p) = 'object'
    and (select count(*) from jsonb_object_keys(p)) between 1 and 3
    and (select bool_and(k in ('inscripcion', 'alimentacion', 'parqueo')
                         and jsonb_typeof(v) = 'number'
                         and (v #>> '{}')::numeric between 1 and 100
                         and (v #>> '{}')::numeric = trunc((v #>> '{}')::numeric))
           from jsonb_each(p) e(k, v))
    and (select array_agg(k order by k) from jsonb_object_keys(p) k)
        = (select array_agg(x order by x) from unnest(a) x)
    and (select max((v #>> '{}')::int) from jsonb_each(p) e(k, v)) = pct,
    false);
$$;
revoke execute on function interno.metropolitano_porcentajes_ok(jsonb, text[], int) from public, anon;

alter table public.metropolitano_codigos add column porcentajes jsonb;
update public.metropolitano_codigos c
   set porcentajes = (select jsonb_object_agg(a, c.porcentaje) from unnest(c.aplica) a);
alter table public.metropolitano_codigos
  alter column porcentajes set not null,
  add constraint metropolitano_codigos_porcentajes_ok
    check (interno.metropolitano_porcentajes_ok(porcentajes, aplica, porcentaje));
comment on column public.metropolitano_codigos.porcentajes is
  'El porcentaje de cada cosa que cubre el código: {"inscripcion": 30, "parqueo": 100}. aplica son sus cosas y porcentaje el mayor.';

-- La bitácora anota también el cambio de los porcentajes.
drop trigger auditar on public.metropolitano_codigos;
create trigger auditar after insert or delete or update on public.metropolitano_codigos
  for each row execute function interno.auditar('porcentaje', 'porcentajes', 'anulado', 'usado_por');

-- Lo que usó cada inscripción (el acta: no se recalcula si el código cambia).
alter table public.metropolitano_inscripciones add column descuento_porcentajes jsonb;
update public.metropolitano_inscripciones
   set descuento_porcentajes = (select jsonb_object_agg(a, descuento_pct) from unnest(coalesce(descuento_aplica, '{inscripcion}')) a)
 where codigo_descuento is not null and descuento_pct is not null;

-- Generar códigos con un porcentaje para cada cosa (solo administración).
create function public.metropolitano_codigos_crear(p_porcentajes jsonb, p_cantidad int, p_nota text)
returns setof public.metropolitano_codigos
language plpgsql
security definer
set search_path = public
as $$
declare
  letras constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  orden constant text[] := array['inscripcion', 'alimentacion', 'parqueo'];
  c text;
  k int;
  hechos int := 0;
  v_aplica text[];
  v_pct int;
begin
  if not coalesce(public.soy_admin(), false) then
    raise exception 'Solo administración genera códigos de descuento.';
  end if;
  if jsonb_typeof(p_porcentajes) is distinct from 'object'
     or not exists (select 1 from jsonb_object_keys(p_porcentajes)) then
    raise exception 'Marca para qué sirve el código: la inscripción, la alimentación o el parqueo.';
  end if;
  if exists (select 1 from jsonb_object_keys(p_porcentajes) k2 where not (k2 = any (orden))) then
    raise exception 'El código sirve para la inscripción, la alimentación o el parqueo.';
  end if;
  if exists (select 1 from jsonb_each(p_porcentajes) e(k2, v)
              where jsonb_typeof(v) <> 'number' or (v #>> '{}')::numeric not between 1 and 100
                 or (v #>> '{}')::numeric <> trunc((v #>> '{}')::numeric)) then
    raise exception 'El descuento de cada cosa va de 1 a 100 %%, sin decimales.';
  end if;
  if p_cantidad is null or p_cantidad < 1 or p_cantidad > 100 then
    raise exception 'Se generan de 1 a 100 códigos de una vez.';
  end if;
  select array_agg(k2 order by array_position(orden, k2)), max((p_porcentajes->>k2)::int)
    into v_aplica, v_pct from jsonb_object_keys(p_porcentajes) k2;
  while hechos < p_cantidad loop
    c := 'MET-';
    for k in 1 .. 8 loop
      c := c || substr(letras, 1 + (get_byte(extensions.gen_random_bytes(1), 0) % length(letras)), 1);
      if k = 4 then c := c || '-'; end if;
    end loop;
    begin
      insert into public.metropolitano_codigos (codigo, porcentaje, porcentajes, nota, creado_por, aplica)
      values (c, v_pct, p_porcentajes, nullif(left(btrim(coalesce(p_nota, '')), 200), ''), auth.uid(), v_aplica);
      hechos := hechos + 1;
    exception when unique_violation then
      null;  -- otro igual: se saca otro
    end;
  end loop;
  return query select * from public.metropolitano_codigos order by creado desc limit p_cantidad;
end;
$$;
revoke execute on function public.metropolitano_codigos_crear(jsonb, int, text) from public, anon;
grant execute on function public.metropolitano_codigos_crear(jsonb, int, text) to authenticated;

-- La forma vieja (un porcentaje para todo lo que cubre): arma el jsonb y llama a la nueva.
create or replace function public.metropolitano_codigos_crear(p_porcentaje int, p_cantidad int, p_nota text, p_aplica text[] default '{inscripcion}')
returns setof public.metropolitano_codigos
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_porcentaje is null or p_porcentaje < 1 or p_porcentaje > 100 then
    raise exception 'El descuento va de 1 a 100 %%.';
  end if;
  return query select * from public.metropolitano_codigos_crear(
    (select jsonb_object_agg(a, p_porcentaje) from (select distinct unnest(coalesce(p_aplica, '{}')) a) t),
    p_cantidad, p_nota);
end;
$$;
revoke execute on function public.metropolitano_codigos_crear(int, int, text, text[]) from public, anon;
grant execute on function public.metropolitano_codigos_crear(int, int, text, text[]) to authenticated;

-- Para el formulario: también el porcentaje de cada cosa.
create or replace function public.metropolitano_codigo_ver(p_codigo text)
 returns jsonb
 language sql
 stable security definer
 set search_path to 'public'
as $function$
  select coalesce(
    (select jsonb_build_object('ok', true, 'codigo', c.codigo, 'porcentaje', c.porcentaje, 'aplica', to_jsonb(c.aplica),
                               'porcentajes', c.porcentajes, 'torneos', to_jsonb(c.torneos))
       from public.metropolitano_codigos c
      where c.codigo = upper(btrim(coalesce(p_codigo, ''))) and not c.anulado and c.usado_por is null
        and public.metropolitano_recibe()),
    jsonb_build_object('ok', false, 'error', 'Ese código no existe, ya se usó o fue anulado.'));
$function$;

do $migracion$
declare
  cambios constant jsonb := jsonb_build_array(
    jsonb_build_array('public.metropolitano_inscribir(jsonb)',
      $a$  v_menos_parq numeric;$a$,
      $a$  v_menos_parq numeric;
  v_porc jsonb;
  v_pct_parq int;$a$),
    -- Al leer el código, también el porcentaje de cada cosa.
    jsonb_build_array('public.metropolitano_inscribir(jsonb)',
      $a$      select c.porcentaje, c.aplica,$a$,
      $a$      select c.porcentaje, c.aplica, c.porcentajes,$a$),
    jsonb_build_array('public.metropolitano_inscribir(jsonb)',
      $a$        into v_pct, v_aplica, v_menos from public.metropolitano_codigos c$a$,
      $a$        into v_pct, v_aplica, v_porc, v_menos from public.metropolitano_codigos c$a$),
    jsonb_build_array('public.metropolitano_inscribir(jsonb)',
      $a$      r := r || jsonb_build_object('codigo', v_cod, 'descuento', v_pct, 'descuento_aplica', to_jsonb(v_aplica),$a$,
      $a$      r := r || jsonb_build_object('codigo', v_cod, 'descuento', v_pct, 'descuento_aplica', to_jsonb(v_aplica), 'descuento_porcentajes', v_porc,$a$),
    -- Al final de la persona: en cada cosa, SU porcentaje.
    jsonb_build_array('public.metropolitano_inscribir(jsonb)',
      $a$      v_pct := (r->>'descuento')::int;
      v_aplica := array(select jsonb_array_elements_text(r->'descuento_aplica'));
      v_menos_parq := case when 'parqueo' = any (v_aplica) then round(coalesce((r->>'parqueo_usd')::numeric, 0) * v_pct / 100.0, 2) else 0 end;
      v_menos := case when 'inscripcion' = any (v_aplica) then round((r->>'monto_insc')::numeric * v_pct / 100.0, 2) else 0 end
               + v_menos_parq
               + case when 'alimentacion' = any (v_aplica) then round(coalesce((r->>'comidas_usd')::numeric, 0) * v_pct / 100.0, 2) else 0 end;$a$,
      $a$      v_porc := r->'descuento_porcentajes';
      v_pct_parq := coalesce((v_porc->>'parqueo')::int, 0);
      v_menos_parq := round(coalesce((r->>'parqueo_usd')::numeric, 0) * v_pct_parq / 100.0, 2);
      v_menos := round((r->>'monto_insc')::numeric * coalesce((v_porc->>'inscripcion')::int, 0) / 100.0, 2)
               + v_menos_parq
               + round(coalesce((r->>'comidas_usd')::numeric, 0) * coalesce((v_porc->>'alimentacion')::int, 0) / 100.0, 2);$a$),
    jsonb_build_array('public.metropolitano_inscribir(jsonb)',
      $a$                                     'parqueo_crc', round((r->>'parqueo_crc')::numeric * (100 - v_pct) / 100.0));$a$,
      $a$                                     'parqueo_crc', round((r->>'parqueo_crc')::numeric * (100 - v_pct_parq) / 100.0));$a$),
    -- Se guarda lo que usó (el acta).
    jsonb_build_array('public.metropolitano_inscribir(jsonb)',
      $a$        codigo_descuento, descuento_pct, descuento_aplica, parqueo,$a$,
      $a$        codigo_descuento, descuento_pct, descuento_aplica, descuento_porcentajes, parqueo,$a$),
    jsonb_build_array('public.metropolitano_inscribir(jsonb)',
      $a$        case when r->>'codigo' is not null then array(select jsonb_array_elements_text(r->'descuento_aplica')) end,$a$,
      $a$        case when r->>'codigo' is not null then array(select jsonb_array_elements_text(r->'descuento_aplica')) end,
        case when r->>'codigo' is not null then r->'descuento_porcentajes' end,$a$),
    -- Cambiar de torneo: el porcentaje de la inscripción, no el mayor del código.
    jsonb_build_array('interno.metropolitano_torneos_cambio(uuid,text[],text,uuid,boolean)',
      $a$                then coalesce(v.descuento_pct, 0) else 0 end;$a$,
      $a$                then coalesce((v.descuento_porcentajes->>'inscripcion')::int, v.descuento_pct, 0) else 0 end;$a$),
    jsonb_build_array('public.metropolitano_tesoreria_pagos()',
      $a$'descuento_aplica', m.descuento_aplica,$a$,
      $a$'descuento_aplica', m.descuento_aplica, 'descuento_porcentajes', m.descuento_porcentajes,$a$)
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
    if position(c->>1 in substr(d, position(c->>1 in d) + 1)) > 0 then
      raise exception 'El texto «%» está más de una vez en %', c->>1, f;
    end if;
    defs := defs || jsonb_build_object(f, replace(d, c->>1, c->>2));
  end loop;
  for f, d in select key, value from jsonb_each_text(defs) loop
    execute d;
  end loop;
end
$migracion$;
