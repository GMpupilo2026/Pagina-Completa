-- La pizarra del seminario, también para un árbitro, con permiso (20/12/2026).
--
-- El instructor pidió que los árbitros también puedan usar la pizarra, pero
-- solo con su permiso. Como la palabra: el instructor se la da a UNA persona
-- de la sala a la vez y se la quita cuando quiere.
--
-- 1. seminario_salas.pizarra_de: quién, además del instructor, puede dibujar.
-- 2. seminario_pizarra_permiso(p_sala, p_arbitro): solo el instructor de la
--    sala abierta, y solo a alguien admitido en ella. Con null la quita.
-- 3. seminario_pizarra_trazo(p_sala, p_trazo, p_quitar): el árbitro con el
--    permiso agrega UN trazo (o quita el último suyo). No reemplaza la lista
--    entera, como hace el instructor: así no puede borrar lo de los demás, y
--    dos que dibujan a la vez no se pisan (la fila se bloquea con FOR UPDATE).
--    El trazo cae en la diapositiva que se proyecta (la de la sala, no la que
--    diga el pedido) y lleva su autor en "a". Se guardan solo c, g y p.
--
-- Seguridad: SECURITY DEFINER con search_path vacío, revoke de public y anon,
-- el permiso dentro de coalesce(…, false) y (select auth.uid()) envuelto.
-- Dar la pizarra no reparte un acceso que dure: se acaba con la sala, así que
-- no va a la bitácora de auditoría (como la palabra).

alter table public.seminario_salas
  add column pizarra_de uuid references public.profiles(id) on delete set null;
comment on column public.seminario_salas.pizarra_de is
  'El árbitro al que el instructor le dio la pizarra (uno a la vez). La escribe solo seminario_pizarra_permiso.';

create function public.seminario_pizarra_permiso(p_sala uuid, p_arbitro uuid)
returns void
language plpgsql
security definer
set search_path to ''
as $$
begin
  perform interno.seminario_mia_abierta(p_sala);
  if p_arbitro is not null and not coalesce(exists (
       select 1 from public.seminario_participantes
        where sala_id = p_sala and arbitro_id = p_arbitro and estado = 'admitido'), false) then
    raise exception 'Esa persona no está en la sala.';
  end if;
  update public.seminario_salas set pizarra_de = p_arbitro, actualizada_en = now()
   where id = p_sala;
end;
$$;
revoke execute on function public.seminario_pizarra_permiso(uuid, uuid) from public, anon;
grant execute on function public.seminario_pizarra_permiso(uuid, uuid) to authenticated;

create function public.seminario_pizarra_trazo(p_sala uuid, p_trazo jsonb, p_quitar boolean default false)
returns void
language plpgsql
security definer
set search_path to ''
as $$
declare
  s public.seminario_salas;
  v_yo uuid := (select auth.uid());
  v_trazos jsonb;
  v_ultimo int;
begin
  if not coalesce(p_sala in (select interno.seminario_admitido_en()), false) then
    raise exception 'No estás admitido en esa sala.';
  end if;
  select * into s from public.seminario_salas where id = p_sala and cerrada_en is null for update;
  if not coalesce(s.pizarra_de = v_yo, false) then
    raise exception 'El instructor no te dio la pizarra.';
  end if;
  -- Lo que ya hay en esta diapositiva; si la pizarra es de otra, se empieza de cero.
  if s.pizarra is not null and (s.pizarra->>'tema') is not distinct from s.tema
     and (s.pizarra->>'d')::int is not distinct from s.diapositiva
     and jsonb_typeof(s.pizarra->'trazos') = 'array' then
    v_trazos := s.pizarra->'trazos';
  else
    v_trazos := '[]'::jsonb;
  end if;
  if coalesce(p_quitar, false) then
    select max(n) - 1 into v_ultimo
      from jsonb_array_elements(v_trazos) with ordinality as e(x, n)
     where x->>'a' = v_yo::text;
    if v_ultimo is null then return; end if;
    v_trazos := v_trazos - v_ultimo;
  else
    if p_trazo is null or jsonb_typeof(p_trazo) <> 'object' or jsonb_typeof(p_trazo->'p') is distinct from 'array'
       or jsonb_array_length(p_trazo->'p') not between 1 and 400 or jsonb_array_length(v_trazos) >= 400 then
      raise exception 'Ese trazo no es válido o la pizarra está llena.';
    end if;
    v_trazos := v_trazos || jsonb_build_array(jsonb_build_object(
      'c', left(p_trazo->>'c', 20),
      'g', case when jsonb_typeof(p_trazo->'g') = 'number' then least(greatest((p_trazo->>'g')::numeric, 1), 30) else 3 end,
      'p', p_trazo->'p',
      'a', v_yo));
  end if;
  if octet_length(v_trazos::text) > 190000 then
    raise exception 'La pizarra está llena: que el instructor borre un poco.';
  end if;
  update public.seminario_salas
     set pizarra = jsonb_build_object('tema', s.tema, 'd', s.diapositiva, 'trazos', v_trazos), actualizada_en = now()
   where id = p_sala;
end;
$$;
revoke execute on function public.seminario_pizarra_trazo(uuid, jsonb, boolean) from public, anon;
grant execute on function public.seminario_pizarra_trazo(uuid, jsonb, boolean) to authenticated;
