-- Metropolitano 2026: la alimentación día por día, con el plato de cada día.
--
-- Pedido del dueño (27/11/2026): «en la alimentación también marcar el día y
-- el tiempo de comida que va a adquirir». Y su decisión: el plato y quién lo
-- prepara se eligen cada día por separado.
--
-- 1. metropolitano_inscripciones.comidas_dias: [{ dia, comida, menu }], cada
--    día y tiempo de comida que compra, con el plato de ese día (o null si esa
--    comida no tiene menú: entonces es una solicitud sin costo, como antes).
--    comidas, comidas_desde y comidas_hasta se siguen guardando (las comidas
--    marcadas y del primer al último día): las usan el correo, corregir y la
--    estimación de los platos de más.
-- 2. interno.metropolitano_menu_dias(): valida cada celda (días del 26 de
--    diciembre al 3 de enero, sin repetir, el plato de la comida y activo) y
--    cobra el plato de cada celda. Comprueba que las comidas y los días cuadren
--    con comidas, comidas_desde y comidas_hasta. La misma cuenta que
--    js/metropolitano-menu.js (costoDias).
-- 3. metropolitano_inscribir(): con comidas_dias, cobra día por día; sin él (la
--    forma de antes), como antes. Guarda comidas_dias.
-- 4. metropolitano_logistica(): los platos de cada día cuentan las celdas
--    marcadas (interno.metropolitano_come); sin comidas_dias, del primer al
--    último día, como antes.
-- 5. metropolitano_corregir(): si se cambian las comidas o sus días (solo las
--    sin costo se pueden cambiar), comidas_dias se borra y vale el rango.
--
-- Ver «La alimentación día por día» en docs/decisiones/cuentas-y-formularios.md.

alter table public.metropolitano_inscripciones add column comidas_dias jsonb;

create or replace function interno.metropolitano_menu_dias(p jsonb, p_comidas jsonb, p_desde date, p_hasta date)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  e jsonb;
  v_dia date;
  v_comida text;
  v_id uuid;
  v_m public.metropolitano_menu%rowtype;
  v_cocina text;
  v_det jsonb := '[]'::jsonb;
  v_dias jsonb := '[]'::jsonb;
  v_total numeric := 0;
  v_vistos text[] := '{}';
  v_de text;
begin
  if jsonb_typeof(p) is distinct from 'array' or jsonb_array_length(p) = 0 or jsonb_array_length(p) > 27 then
    raise exception 'marca cada día los tiempos de comida que va a adquirir.';
  end if;
  for e in select * from jsonb_array_elements(p) loop
    if jsonb_typeof(e) is distinct from 'object' or coalesce(e->>'dia', '') !~ '^(2026-12|2027-01)-[0-3][0-9]$'
       or coalesce(e->>'comida', '') not in ('desayuno', 'almuerzo', 'cena') then
      raise exception 'revisa los días de la alimentación.';
    end if;
    v_dia := (e->>'dia')::date;
    v_comida := e->>'comida';
    if v_dia < date '2026-12-26' or v_dia > date '2027-01-03' then
      raise exception 'la alimentación es del 26 de diciembre al 3 de enero.';
    end if;
    if (v_dia::text || v_comida) = any (v_vistos) then
      raise exception 'revisa los días de la alimentación: hay uno repetido.';
    end if;
    v_vistos := v_vistos || (v_dia::text || v_comida);
    -- Una comida con menú lleva el plato de ese día; sin menú, es una solicitud sin costo.
    if exists (select 1 from public.metropolitano_menu m where m.comida = v_comida and m.activo) then
      v_de := case v_comida when 'desayuno' then 'del desayuno' when 'almuerzo' then 'del almuerzo' else 'de la cena' end;
      if coalesce(e->>'menu', '') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
        raise exception 'falta elegir el plato % del %.', v_de, interno.metropolitano_dia(v_dia);
      end if;
      v_id := (e->>'menu')::uuid;
      select * into v_m from public.metropolitano_menu m where m.id = v_id and m.comida = v_comida and m.activo;
      if not found then
        raise exception 'el plato % del % ya no está en el menú: elige otro.', v_de, interno.metropolitano_dia(v_dia);
      end if;
      select c.nombre into v_cocina from public.metropolitano_menu_cocinas c where c.id = v_m.cocina;
      v_det := v_det || jsonb_build_object('comida', v_comida, 'dia', v_dia, 'id', v_m.id, 'nombre', v_m.nombre, 'cocina', v_cocina,
        'precio_usd', v_m.precio_usd, 'dias', 1, 'usd', v_m.precio_usd);
      v_dias := v_dias || jsonb_build_object('dia', v_dia, 'comida', v_comida, 'menu', v_m.id);
      v_total := v_total + v_m.precio_usd;
    else
      v_dias := v_dias || jsonb_build_object('dia', v_dia, 'comida', v_comida, 'menu', null);
    end if;
  end loop;
  -- Las comidas y del primer al último día tienen que cuadrar con lo que se guarda aparte.
  if (select array_agg(distinct x->>'comida' order by x->>'comida') from jsonb_array_elements(p) x)
       is distinct from (select array_agg(distinct c order by c) from jsonb_array_elements_text(coalesce(p_comidas, '[]'::jsonb)) c)
     or (select min((x->>'dia')::date) from jsonb_array_elements(p) x) is distinct from p_desde
     or (select max((x->>'dia')::date) from jsonb_array_elements(p) x) is distinct from p_hasta then
    raise exception 'revisa los días de la alimentación.';
  end if;
  return jsonb_build_object('usd', round(v_total, 2), 'detalle', case when jsonb_array_length(v_det) > 0 then v_det end, 'dias', v_dias);
end;
$$;
revoke execute on function interno.metropolitano_menu_dias(jsonb, jsonb, date, date) from public, anon, authenticated;

-- ¿Come esa comida ese día? Con comidas_dias, la celda; sin él, del primer al último día.
create or replace function interno.metropolitano_come(p_comidas text[], p_desde date, p_hasta date, p_dias jsonb, p_comida text, p_dia date)
returns boolean
language sql
immutable
as $$
  select case when jsonb_typeof(p_dias) = 'array' and jsonb_array_length(p_dias) > 0
              then exists (select 1 from jsonb_array_elements(p_dias) e where e->>'dia' = p_dia::text and e->>'comida' = p_comida)
              else coalesce(p_comida = any (p_comidas) and p_dia between p_desde and p_hasta, false) end;
$$;
revoke execute on function interno.metropolitano_come(text[], date, date, jsonb, text, date) from public, anon, authenticated;

do $migracion$
declare
  cambios constant jsonb := jsonb_build_array(
    -- inscribir: con comidas_dias, se cobra día por día.
    jsonb_build_array('public.metropolitano_inscribir(jsonb)',
      $a$        v_menu := interno.metropolitano_menu_costo(r->'comidas', x->'menu', (x->>'comidas_desde')::date, (x->>'comidas_hasta')::date);$a$,
      $a$        v_menu := case when jsonb_typeof(x->'comidas_dias') = 'array' and jsonb_array_length(x->'comidas_dias') > 0
                       then interno.metropolitano_menu_dias(x->'comidas_dias', r->'comidas', (x->>'comidas_desde')::date, (x->>'comidas_hasta')::date)
                       else interno.metropolitano_menu_costo(r->'comidas', x->'menu', (x->>'comidas_desde')::date, (x->>'comidas_hasta')::date) end;$a$),
    -- inscribir: se guardan los días y tiempos marcados (también los sin menú).
    jsonb_build_array('public.metropolitano_inscribir(jsonb)',
      $a$      r := r || jsonb_build_object('alimentacion', 'si');$a$,
      $a$      r := r || jsonb_build_object('alimentacion', 'si',
        'comidas_dias', case when jsonb_typeof(x->'comidas_dias') = 'array' and jsonb_array_length(x->'comidas_dias') > 0
                              and not (r->>'rol' = 'jugador' and r->>'titulo' in ('GM', 'IM', 'WGM')) then v_menu->'dias' end);$a$),
    jsonb_build_array('public.metropolitano_inscribir(jsonb)',
      $a$alimentacion, menu, comidas_usd, tal_vez,$a$,
      $a$alimentacion, menu, comidas_usd, comidas_dias, tal_vez,$a$),
    jsonb_build_array('public.metropolitano_inscribir(jsonb)',
      $a$        coalesce((r->>'comidas_usd')::numeric, 0), case when jsonb_typeof(r->'tal_vez') = 'object' then r->'tal_vez' end,$a$,
      $a$        coalesce((r->>'comidas_usd')::numeric, 0), case when jsonb_typeof(r->'comidas_dias') = 'array' then r->'comidas_dias' end,
        case when jsonb_typeof(r->'tal_vez') = 'object' then r->'tal_vez' end,$a$),
    -- logística: los platos de cada día, por celda.
    jsonb_build_array('public.metropolitano_logistica()',
      $a$(select count(*) from act a where 'desayuno' = any (a.comidas) and d.d between a.comidas_desde and a.comidas_hasta)$a$,
      $a$(select count(*) from act a where interno.metropolitano_come(a.comidas, a.comidas_desde, a.comidas_hasta, a.comidas_dias, 'desayuno', d.d))$a$),
    jsonb_build_array('public.metropolitano_logistica()',
      $a$(select count(*) from act a where 'almuerzo' = any (a.comidas) and d.d between a.comidas_desde and a.comidas_hasta)$a$,
      $a$(select count(*) from act a where interno.metropolitano_come(a.comidas, a.comidas_desde, a.comidas_hasta, a.comidas_dias, 'almuerzo', d.d))$a$),
    jsonb_build_array('public.metropolitano_logistica()',
      $a$(select count(*) from act a where 'cena' = any (a.comidas) and d.d between a.comidas_desde and a.comidas_hasta)$a$,
      $a$(select count(*) from act a where interno.metropolitano_come(a.comidas, a.comidas_desde, a.comidas_hasta, a.comidas_dias, 'cena', d.d))$a$),
    -- corregir: cambiar las comidas o sus días vuelve al rango.
    jsonb_build_array('public.metropolitano_corregir(text,jsonb)',
      $a$             comidas = v_comidas, comidas_desde = v_cdesde, comidas_hasta = v_chasta,$a$,
      $a$             comidas = v_comidas, comidas_desde = v_cdesde, comidas_hasta = v_chasta,
             comidas_dias = case when v_comidas is distinct from v_r.comidas or v_cdesde is distinct from v_r.comidas_desde
                                      or v_chasta is distinct from v_r.comidas_hasta then null else comidas_dias end,$a$)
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
