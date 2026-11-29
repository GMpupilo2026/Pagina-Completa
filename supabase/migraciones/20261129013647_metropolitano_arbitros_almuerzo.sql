-- Metropolitano 2026: el almuerzo de los árbitros lo da la organización.
--
-- Pedido del dueño (28/11/2026): «a los árbitros la organización les dará el
-- almuerzo, entonces avisarles cuando llenen el formulario, pero consultarles
-- si desean apartar para desayunos y cenas y qué días», «y que pongan si tienen
-- alguna alergia o vegetariana o cosas así».
--
-- 1. metropolitano_inscribir(): el árbitro no aparta ni paga almuerzos (ni con
--    «sí», día por día, ni con «aún no lo sé»): se le dice y no se inscribe.
--    Los desayunos y las cenas los aparta como cualquiera, con su precio. Su
--    dieta o alergias ya se guardaban siempre que vinieran (el formulario ahora
--    se las pide aunque no aparte nada: almuerza con la organización).
-- 2. metropolitano_logistica(): los almuerzos de cada día del torneo (26 al 30
--    de diciembre) cuentan a cada árbitro activo.
--
-- Ver «El almuerzo de los árbitros» en docs/decisiones/cuentas-y-formularios.md.

do $migracion$
declare
  cambios constant jsonb := jsonb_build_array(
    jsonb_build_array('public.metropolitano_inscribir(jsonb)',
      $a$    if x->>'alimentacion' = 'si' and jsonb_array_length(r->'comidas') = 0$a$,
      $a$    -- El almuerzo de los árbitros lo da la organización: no se aparta ni se cobra.
    if r->>'rol' = 'arbitro' and (exists (select 1 from jsonb_array_elements_text(coalesce(r->'comidas', '[]'::jsonb)) e where e = 'almuerzo')
        or (jsonb_typeof(x->'comidas_dias') = 'array' and exists (select 1 from jsonb_array_elements(x->'comidas_dias') e where e->>'comida' = 'almuerzo'))
        or (jsonb_typeof(x#>'{tal_vez,comidas}') = 'array' and exists (select 1 from jsonb_array_elements_text(x#>'{tal_vez,comidas}') e where e = 'almuerzo'))) then
      return jsonb_build_object('ok', false, 'persona', i, 'error', case when quien = '' then 'El almuerzo de los árbitros lo da la organización: marca solo desayunos o cenas.'
        else quien || 'el almuerzo de los árbitros lo da la organización: marca solo desayunos o cenas.' end);
    end if;
    if x->>'alimentacion' = 'si' and jsonb_array_length(r->'comidas') = 0$a$),
    jsonb_build_array('public.metropolitano_logistica()',
      $a$        'almuerzo', (select count(*) from act a where interno.metropolitano_come(a.comidas, a.comidas_desde, a.comidas_hasta, a.comidas_dias, 'almuerzo', d.d))$a$,
      $a$        'almuerzo', (select count(*) from act a where interno.metropolitano_come(a.comidas, a.comidas_desde, a.comidas_hasta, a.comidas_dias, 'almuerzo', d.d))
                    -- el de los árbitros, que da la organización los días del torneo
                    + (select count(*) from act a where a.rol = 'arbitro' and d.d between date '2026-12-26' and date '2026-12-30')$a$)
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
