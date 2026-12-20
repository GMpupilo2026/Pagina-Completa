-- El examen de práctica del seminario, pregunta por pregunta (20/12/2026).
--
-- Hasta ahora la entrega guardaba solo cuántas acertó cada árbitro. El
-- instructor pidió ver las notas por pregunta: cuáles falló cada uno y qué
-- pregunta se le cae a la sala entera. Para eso la entrega guarda también el
-- detalle, una fila por pregunta:
--   {"i": índice en el banco, "t": el enunciado, "ok": acertó, "r": la opción elegida (o null)}
-- El enunciado va con el índice para que, si el banco cambia de orden, la
-- página lo empareje por el texto y no le cuelgue la respuesta a otra pregunta.
--
-- 1. seminario_examenes.detalle (jsonb, puede ser nulo: las entregas de antes
--    no lo tienen y las páginas viejas abiertas lo siguen mandando sin él).
-- 2. seminario_entregar_examen gana p_detalle (con valor por defecto, así la
--    página vieja sigue entregando). Si llega, tiene que cuadrar: tantas filas
--    como preguntas y tantos «ok» como aciertos; si no, se rechaza.
--    Se borra la versión de tres argumentos: dos versiones serían ambiguas.
-- 3. seminario_examenes_de devuelve el detalle (cambia lo que devuelve, por eso
--    se borra y se vuelve a crear). Sigue siendo solo del instructor o de
--    administración.
--
-- Seguridad: las dos funciones son SECURITY DEFINER con search_path vacío,
-- revoke de public y anon, y el permiso dentro de coalesce(…, false).

alter table public.seminario_examenes
  add column detalle jsonb
  check (detalle is null or (jsonb_typeof(detalle) = 'array' and jsonb_array_length(detalle) between 1 and 100));
comment on column public.seminario_examenes.detalle is
  'Lo que contestó en cada pregunta: [{i, t, ok, r}]. Lo escribe solo seminario_entregar_examen; nulo en las entregas anteriores al 20/12/2026.';

drop function public.seminario_entregar_examen(uuid, integer, integer);

create function public.seminario_entregar_examen(p_sala uuid, p_aciertos integer, p_total integer, p_detalle jsonb default null)
returns numeric
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_nota numeric(5,2);
  v_det jsonb;
begin
  if not coalesce(p_sala in (select interno.seminario_admitido_en()), false) then
    raise exception 'No estás admitido en esa sala.';
  end if;
  if not coalesce((select examen_abierto from public.seminario_salas where id = p_sala), false) then
    raise exception 'El examen no está abierto.';
  end if;
  if p_total is null or p_total not between 1 and 100 or p_aciertos is null or p_aciertos not between 0 and p_total then
    raise exception 'Resultado no válido.';
  end if;
  if p_detalle is not null then
    if jsonb_typeof(p_detalle) <> 'array' or jsonb_array_length(p_detalle) <> p_total then
      raise exception 'El detalle no cuadra con el examen.';
    end if;
    -- Se guarda solo lo que se espera, con el enunciado recortado.
    select jsonb_agg(jsonb_build_object(
             'i', case when jsonb_typeof(x->'i') = 'number' then (x->>'i')::int end,
             't', left(x->>'t', 500),
             'ok', coalesce((x->>'ok')::boolean, false),
             'r', case when jsonb_typeof(x->'r') = 'number' then (x->>'r')::int end)
           order by n)
      into v_det
      from jsonb_array_elements(p_detalle) with ordinality as e(x, n)
     where jsonb_typeof(x) = 'object';
    if v_det is null or jsonb_array_length(v_det) <> p_total
       or (select count(*) from jsonb_array_elements(v_det) y where (y->>'ok')::boolean) <> p_aciertos then
      raise exception 'El detalle no cuadra con el examen.';
    end if;
  end if;
  v_nota := round(p_aciertos * 100.0 / p_total, 2);
  insert into public.seminario_examenes (sala_id, arbitro_id, aciertos, total, nota, detalle)
  values (p_sala, (select auth.uid()), p_aciertos, p_total, v_nota, v_det)
  on conflict (sala_id, arbitro_id) do nothing;
  if not found then raise exception 'Ya entregaste el examen de esta sala.'; end if;
  return v_nota;
end;
$$;
revoke execute on function public.seminario_entregar_examen(uuid, integer, integer, jsonb) from public, anon;
grant execute on function public.seminario_entregar_examen(uuid, integer, integer, jsonb) to authenticated;

drop function public.seminario_examenes_de(uuid);

create function public.seminario_examenes_de(p_sala uuid)
returns table(arbitro_id uuid, nombre text, aciertos integer, total integer, nota numeric, entregado_en timestamptz, detalle jsonb)
language sql
stable
security definer
set search_path to ''
as $$
  select e.arbitro_id, coalesce(nullif(btrim(pr.full_name), ''), 'Árbitro sin nombre'), e.aciertos, e.total, e.nota, e.entregado_en, e.detalle
    from public.seminario_examenes e
    join public.profiles pr on pr.id = e.arbitro_id
    join public.seminario_salas s on s.id = e.sala_id
   where e.sala_id = p_sala
     and coalesce(s.instructor_id = (select auth.uid()) or public.soy_admin(), false)
   order by e.nota desc, e.entregado_en;
$$;
revoke execute on function public.seminario_examenes_de(uuid) from public, anon;
grant execute on function public.seminario_examenes_de(uuid) to authenticated;
