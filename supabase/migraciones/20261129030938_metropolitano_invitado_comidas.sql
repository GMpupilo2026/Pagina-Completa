-- Metropolitano 2026: el invitado elige sus comidas, sin pagarlas.
--
-- Pedido del dueño (28/11/2026): «que a todos los titulados que las bases
-- dicen que son invitados (GM, IM y WGM: "no deberán pagar el costo de
-- inscripción, además se le proveerá el alojamiento y la alimentación")
-- automáticamente les salga en 0; igual en la alimentación, decirle que no
-- debe pagarla pero que sí debe seleccionar las que va a requerir».
--
-- Hasta ahora al invitado no se le preguntaba nada de la alimentación (se
-- daba por hecho todos los días de su estadía). Ahora responde como todos y
-- marca día por día lo que va a requerir (y el plato, si hay menú):
--
-- 1. metropolitano_inscribir(): el invitado con «sí» tiene que marcar alguna
--    comida (y si no se hospeda, sin desayunos: pedido del dueño, «si elige
--    hospedaje se le dan las 3 comidas, si elige sin hospedaje solo el almuerzo
--    y la cena»), y sus comidas se guardan con su menú y sus días, como las de
--    cualquiera, pero con comidas_usd = 0 y sin sumarlas al monto.
-- 2. metropolitano_logistica(): las comidas del invitado se cuentan por lo que
--    marcó; el invitado sin comidas marcadas (los de antes) se sigue contando
--    todos los días de su estadía, como antes. Y en la lista de dietas, el
--    invitado que marcó sus comidas dice cuáles.
--
-- Ver «El invitado elige sus comidas» en docs/decisiones/cuentas-y-formularios.md.

do $migracion$
declare
  cambios constant jsonb := jsonb_build_array(
    jsonb_build_array('public.metropolitano_inscribir(jsonb)',
      $a$    if x->>'alimentacion' = 'si' and jsonb_array_length(r->'comidas') = 0
       and not (r->>'rol' = 'jugador' and r->>'titulo' in ('GM', 'IM', 'WGM')) then$a$,
      $a$    if x->>'alimentacion' = 'si' and jsonb_array_length(r->'comidas') = 0 then$a$),
    -- Sin hospedaje, al invitado la organización le da el almuerzo y la cena: el desayuno, no.
    jsonb_build_array('public.metropolitano_inscribir(jsonb)',
      $a$    if x->>'alimentacion' = 'si' and jsonb_array_length(r->'comidas') = 0 then$a$,
      $a$    if r->>'rol' = 'jugador' and r->>'titulo' in ('GM', 'IM', 'WGM') and not coalesce((x->>'tit_hospedaje')::boolean, true)
       and (exists (select 1 from jsonb_array_elements_text(coalesce(r->'comidas', '[]'::jsonb)) e where e = 'desayuno')
        or (jsonb_typeof(x#>'{tal_vez,comidas}') = 'array' and exists (select 1 from jsonb_array_elements_text(x#>'{tal_vez,comidas}') e where e = 'desayuno'))) then
      return jsonb_build_object('ok', false, 'persona', i, 'error', case when quien = '' then 'Sin hospedaje, la organización le da al invitado el almuerzo y la cena: quita los desayunos.'
        else quien || 'sin hospedaje, la organización le da al invitado el almuerzo y la cena: quita los desayunos.' end);
    end if;
    if x->>'alimentacion' = 'si' and jsonb_array_length(r->'comidas') = 0 then$a$),
    jsonb_build_array('public.metropolitano_inscribir(jsonb)',
      $a$    if not (r->>'rol' = 'jugador' and r->>'titulo' in ('GM', 'IM', 'WGM')) and jsonb_array_length(r->'comidas') > 0 then$a$,
      $a$    -- El invitado (GM, IM o WGM) también marca sus comidas, pero no las paga.
    if jsonb_array_length(r->'comidas') > 0 then$a$),
    jsonb_build_array('public.metropolitano_inscribir(jsonb)',
      $a$        r := r || jsonb_build_object('monto', (r->>'monto')::numeric + (v_menu->>'usd')::numeric,
                                     'menu', v_menu->'detalle', 'comidas_usd', (v_menu->>'usd')::numeric);$a$,
      $a$        r := r || case when r->>'rol' = 'jugador' and r->>'titulo' in ('GM', 'IM', 'WGM')
                       then jsonb_build_object('menu', v_menu->'detalle', 'comidas_usd', 0)
                       else jsonb_build_object('monto', (r->>'monto')::numeric + (v_menu->>'usd')::numeric,
                                               'menu', v_menu->'detalle', 'comidas_usd', (v_menu->>'usd')::numeric) end;$a$),
    jsonb_build_array('public.metropolitano_inscribir(jsonb)',
      $a$        'comidas_dias', case when jsonb_typeof(x->'comidas_dias') = 'array' and jsonb_array_length(x->'comidas_dias') > 0
                              and not (r->>'rol' = 'jugador' and r->>'titulo' in ('GM', 'IM', 'WGM')) then v_menu->'dias' end);$a$,
      $a$        'comidas_dias', case when jsonb_typeof(x->'comidas_dias') = 'array' and jsonb_array_length(x->'comidas_dias') > 0 then v_menu->'dias' end);$a$),
    -- La logística: el invitado que marcó sus comidas ya cuenta por metropolitano_come()
    -- (replace cambia las tres: el desayuno, el almuerzo y la cena).
    jsonb_build_array('public.metropolitano_logistica()',
      $a$(select count(*) from tit t where d.d between t.llega and t.sale)$a$,
      $a$(select count(*) from tit t where d.d between t.llega and t.sale and cardinality(t.comidas) = 0)$a$),
    jsonb_build_array('public.metropolitano_logistica()',
      $a$'hasta', a.comidas_hasta, 'titulado', a.titulado) order by a.numero)$a$,
      $a$'hasta', a.comidas_hasta, 'titulado', a.titulado and cardinality(a.comidas) = 0) order by a.numero)$a$)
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
