-- Metropolitano 2026: los códigos de descuento también para la alimentación y
-- el parqueo, y para todos los roles.
--
-- Pedido del dueño (28/11/2026): «agregar los códigos de descuento a los otros
-- para que puedan exonerar comidas o parqueo» y «al que tenga código de 100 %
-- de descuento, no preguntar sobre el pago».
--
-- 1. Cada código dice para qué sirve (`aplica`): la inscripción, la
--    alimentación, el parqueo o varias. Los que ya existían sirven para la
--    inscripción, como hasta ahora. Administración lo elige al generarlos
--    (metropolitano_codigos_crear, con un parámetro nuevo).
-- 2. metropolitano_codigo_ver() lo dice al formulario.
-- 3. metropolitano_inscribir(): el código se aplica al final, cuando ya se
--    sabe lo de la inscripción, el parqueo y la alimentación de la persona,
--    y baja su porcentaje en cada cosa que cubre (cada una redondeada a
--    céntimos, como js/metropolitano-reglas.js, precio). Sirve a cualquier
--    rol: el entrenador, el acompañante o quien compra solo el parqueo no
--    pagan inscripción, pero sí pueden tener parqueo o comidas. Si a lo que
--    pide la persona el código no le baja nada, no se acepta (antes: «esta
--    inscripción no tiene costo»). Con el parqueo descontado, los colones
--    siguen exactos: el parqueo en colones baja en el mismo porcentaje.
--    Se guarda para qué servía (descuento_aplica).
--
-- Sin nada que cobrar, la base ya no pide método ni comprobante (eso no
-- cambia); la página deja de mostrar el pago. Ver «Los códigos de descuento
-- para la alimentación y el parqueo» en docs/decisiones/cuentas-y-formularios.md.

alter table public.metropolitano_codigos
  add column aplica text[] not null default '{inscripcion}'
    check (cardinality(aplica) between 1 and 3 and aplica <@ array['inscripcion', 'alimentacion', 'parqueo']);

alter table public.metropolitano_inscripciones
  add column descuento_aplica text[];

drop function public.metropolitano_codigos_crear(int, int, text);
create function public.metropolitano_codigos_crear(p_porcentaje int, p_cantidad int, p_nota text, p_aplica text[] default '{inscripcion}')
returns setof public.metropolitano_codigos
language plpgsql
security definer
set search_path = public
as $$
declare
  letras constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  c text;
  k int;
  hechos int := 0;
  v_aplica text[];
begin
  if not coalesce(public.soy_admin(), false) then
    raise exception 'Solo administración genera códigos de descuento.';
  end if;
  if p_porcentaje is null or p_porcentaje < 1 or p_porcentaje > 100 then
    raise exception 'El descuento va de 1 a 100 %%.';
  end if;
  if p_cantidad is null or p_cantidad < 1 or p_cantidad > 100 then
    raise exception 'Se generan de 1 a 100 códigos de una vez.';
  end if;
  -- Para qué sirve, sin repetidos y en un orden fijo.
  select array_agg(a order by array_position(array['inscripcion', 'alimentacion', 'parqueo'], a))
    into v_aplica from (select distinct unnest(coalesce(p_aplica, '{}')) a) t;
  if coalesce(cardinality(v_aplica), 0) = 0 or not (v_aplica <@ array['inscripcion', 'alimentacion', 'parqueo']) then
    raise exception 'Marca para qué sirve el código: la inscripción, la alimentación o el parqueo.';
  end if;
  while hechos < p_cantidad loop
    c := 'MET-';
    for k in 1 .. 8 loop
      c := c || substr(letras, 1 + (get_byte(extensions.gen_random_bytes(1), 0) % length(letras)), 1);
      if k = 4 then c := c || '-'; end if;
    end loop;
    begin
      insert into public.metropolitano_codigos (codigo, porcentaje, nota, creado_por, aplica)
      values (c, p_porcentaje, nullif(left(btrim(coalesce(p_nota, '')), 200), ''), auth.uid(), v_aplica);
      hechos := hechos + 1;
    exception when unique_violation then
      null;  -- otro igual: se saca otro
    end;
  end loop;
  return query select * from public.metropolitano_codigos order by creado desc limit p_cantidad;
end;
$$;
revoke execute on function public.metropolitano_codigos_crear(int, int, text, text[]) from public, anon;
grant execute on function public.metropolitano_codigos_crear(int, int, text, text[]) to authenticated;

-- Para el formulario: si el código sirve, de cuánto es y para qué. Nada más.
create or replace function public.metropolitano_codigo_ver(p_codigo text)
returns jsonb
language sql
stable security definer
set search_path = public
as $$
  select coalesce(
    (select jsonb_build_object('ok', true, 'codigo', c.codigo, 'porcentaje', c.porcentaje, 'aplica', to_jsonb(c.aplica))
       from public.metropolitano_codigos c
      where c.codigo = upper(btrim(coalesce(p_codigo, ''))) and not c.anulado and c.usado_por is null
        and public.metropolitano_recibe()),
    jsonb_build_object('ok', false, 'error', 'Ese código no existe, ya se usó o fue anulado.'));
$$;

do $migracion$
declare
  cambios constant jsonb := jsonb_build_array(
    jsonb_build_array('public.metropolitano_inscribir(jsonb)',
      $a$  v_pct int;$a$,
      $a$  v_pct int;
  v_aplica text[];
  v_menos numeric;
  v_menos_parq numeric;$a$),
    -- Al leer el código, solo se anota: se aplica al final de la persona.
    jsonb_build_array('public.metropolitano_inscribir(jsonb)',
      $a$      select c.porcentaje into v_pct from public.metropolitano_codigos c$a$,
      $a$      select c.porcentaje, c.aplica into v_pct, v_aplica from public.metropolitano_codigos c$a$),
    jsonb_build_array('public.metropolitano_inscribir(jsonb)',
      $a$      if (r->>'monto')::numeric <= 0 then
        return jsonb_build_object('ok', false, 'persona', i, 'error', quien || 'esta inscripción no tiene costo: el código no hace falta.');
      end if;
      v_codigos := v_codigos || v_cod;
      r := r || jsonb_build_object('monto', (r->>'monto')::numeric - round((r->>'monto')::numeric * v_pct / 100.0, 2),
                                   'codigo', v_cod, 'descuento', v_pct);$a$,
      $a$      v_codigos := v_codigos || v_cod;
      r := r || jsonb_build_object('codigo', v_cod, 'descuento', v_pct, 'descuento_aplica', to_jsonb(v_aplica),
                                   'monto_insc', (r->>'monto')::numeric);$a$),
    -- Al final de la persona: el porcentaje en cada cosa que cubre el código.
    jsonb_build_array('public.metropolitano_inscribir(jsonb)',
      $a$    calc := calc || r;$a$,
      $a$    if r->>'codigo' is not null then
      v_pct := (r->>'descuento')::int;
      v_aplica := array(select jsonb_array_elements_text(r->'descuento_aplica'));
      v_menos_parq := case when 'parqueo' = any (v_aplica) then round(coalesce((r->>'parqueo_usd')::numeric, 0) * v_pct / 100.0, 2) else 0 end;
      v_menos := case when 'inscripcion' = any (v_aplica) then round((r->>'monto_insc')::numeric * v_pct / 100.0, 2) else 0 end
               + v_menos_parq
               + case when 'alimentacion' = any (v_aplica) then round(coalesce((r->>'comidas_usd')::numeric, 0) * v_pct / 100.0, 2) else 0 end;
      if v_menos <= 0 then
        return jsonb_build_object('ok', false, 'persona', i, 'error', quien || 'el código ' || (r->>'codigo') || ' no le descuenta nada a lo que pide esta persona: quítalo.');
      end if;
      r := r || jsonb_build_object('monto', (r->>'monto')::numeric - v_menos);
      -- El parqueo descontado, también en colones (exacto, en el mismo porcentaje).
      if v_menos_parq > 0 then
        r := r || jsonb_build_object('parqueo_usd_neto', (r->>'parqueo_usd')::numeric - v_menos_parq,
                                     'parqueo_crc', round((r->>'parqueo_crc')::numeric * (100 - v_pct) / 100.0));
      end if;
    end if;
    calc := calc || r;$a$),
    jsonb_build_array('public.metropolitano_inscribir(jsonb)',
      $a$        v_base + v_iva, round((v_base + v_iva) * 460 + coalesce((r->>'parqueo_crc')::numeric - (r->>'parqueo_usd')::numeric * 460, 0))::int, v_comp, r->>'foto',$a$,
      $a$        v_base + v_iva, round((v_base + v_iva) * 460 + coalesce((r->>'parqueo_crc')::numeric - coalesce(r->>'parqueo_usd_neto', r->>'parqueo_usd')::numeric * 460, 0))::int, v_comp, r->>'foto',$a$),
    jsonb_build_array('public.metropolitano_inscribir(jsonb)',
      $a$(select coalesce(sum((e->>'parqueo_crc')::numeric - (e->>'parqueo_usd')::numeric * 460), 0) from unnest(calc) e)$a$,
      $a$(select coalesce(sum((e->>'parqueo_crc')::numeric - coalesce(e->>'parqueo_usd_neto', e->>'parqueo_usd')::numeric * 460), 0) from unnest(calc) e)$a$),
    -- Se guarda para qué servía el código.
    jsonb_build_array('public.metropolitano_inscribir(jsonb)',
      $a$        codigo_descuento, descuento_pct, parqueo,$a$,
      $a$        codigo_descuento, descuento_pct, descuento_aplica, parqueo,$a$),
    jsonb_build_array('public.metropolitano_inscribir(jsonb)',
      $a$        r->>'codigo', (r->>'descuento')::int,$a$,
      $a$        r->>'codigo', (r->>'descuento')::int,
        case when r->>'codigo' is not null then array(select jsonb_array_elements_text(r->'descuento_aplica')) end,$a$)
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
