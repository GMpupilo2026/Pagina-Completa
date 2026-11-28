-- Cómo llega quien viene de otro país al Metropolitano 2026 (27/11/2026): en
-- avión, en bus internacional, en carro o de otra forma (viaje.medio), con el
-- vuelo, el bus o la placa en viaje.vuelo. Antes el formulario pedía solo el
-- vuelo, y un titulado que viniera por tierra (en bus desde Nicaragua o
-- Panamá) no podía inscribirse: la base le exigía la foto del tiquete aéreo.
-- Ahora el tiquete (de avión o de bus) se pide si llega en avión o en bus.
--
-- La organización NO da transporte del aeropuerto ni de la terminal (lo dijo
-- el dueño): viaje.traslado queda siempre en false, y la logística lista las
-- llegadas de otro país con cómo llega, en vez de los «traslados».
--
-- Como las migraciones del oficio del Estadio: se reemplaza solo ese texto en
-- las funciones que ya existen, y cada reemplazo tiene que encontrarlo.
--
-- Ver «Cómo llega quien viene de afuera» en docs/decisiones/cuentas-y-formularios.md.

do $migracion$
declare
  cambios constant jsonb := jsonb_build_array(
    jsonb_build_array('public.metropolitano_inscribir(jsonb)',
      $a$                     or length(btrim(coalesce(x#>>'{viaje,vuelo}', ''))) < 3 then true$a$,
      $a$                     or coalesce(x#>>'{viaje,medio}', '') not in ('avion', 'bus', 'carro', 'otro')
                     or length(btrim(coalesce(x#>>'{viaje,vuelo}', ''))) < 3 then true$a$),
    jsonb_build_array('public.metropolitano_inscribir(jsonb)',
      $a$faltan los datos del vuelo: el día de llegada, el de salida y el número de vuelo.$a$,
      $a$faltan los datos del viaje: el día de llegada, el de salida, cómo llega y el vuelo, el bus o la placa.$a$),
    jsonb_build_array('public.metropolitano_inscribir(jsonb)',
      $a$if coalesce(x->>'tiquete', '') !~ '^documento/$a$,
      $a$if coalesce(x#>>'{viaje,medio}', '') in ('avion', 'bus') and (coalesce(x->>'tiquete', '') !~ '^documento/$a$),
    jsonb_build_array('public.metropolitano_inscribir(jsonb)',
      $a$o.name = x->>'tiquete') then$a$,
      $a$o.name = x->>'tiquete')) then$a$),
    jsonb_build_array('public.metropolitano_inscribir(jsonb)',
      $a$falta la foto del tiquete aéreo.$a$,
      $a$falta la foto del tiquete (de avión o de bus).$a$),
    jsonb_build_array('public.metropolitano_inscribir(jsonb)',
      $a$case when jsonb_typeof(x->'viaje') = 'object' then x->'viaje' end,$a$,
      $a$case when jsonb_typeof(x->'viaje') = 'object' then (x->'viaje') || '{"traslado": false}'::jsonb end,$a$),
    jsonb_build_array('public.metropolitano_corregir(text,jsonb)',
      $a$'traslado', case when v_r.origen = 'fuera' then coalesce((x#>>'{viaje,traslado}')::boolean, false) else false end);$a$,
      $a$'traslado', false,
          'medio', case when x#>>'{viaje,medio}' in ('avion', 'bus', 'carro', 'otro') then x#>>'{viaje,medio}' end);$a$),
    jsonb_build_array('public.metropolitano_corregir(text,jsonb)',
      $a$falta el número de vuelo.$a$,
      $a$falta el vuelo, el bus o la placa.$a$),
    jsonb_build_array('public.metropolitano_logistica()',
      $a$'vuelo', a.viaje->>'vuelo', 'telefono', a.telefono,$a$,
      $a$'vuelo', a.viaje->>'vuelo', 'medio', a.viaje->>'medio', 'telefono', a.telefono,$a$),
    jsonb_build_array('public.metropolitano_logistica()',
      $a$from act a where coalesce(a.viaje->>'traslado', '') = 'true'), '[]'::jsonb),$a$,
      $a$from act a where a.origen = 'fuera' and coalesce(a.viaje->>'llegada', '') <> ''), '[]'::jsonb),$a$)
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
