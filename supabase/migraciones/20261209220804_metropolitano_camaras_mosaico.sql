-- Las cámaras del Metropolitano: varias a la vez, en pantalla dividida.
--
-- Hasta ahora al aire había UNA cámara (metropolitano_transmision.camara). Con
-- varias cámaras, administración quiere que el público vea varias o todas a la
-- vez, con la pantalla repartida. La grabación sigue siendo una sola: la
-- computadora que graba (la sala de control) dibuja las cámaras elegidas en un
-- lienzo de 1280 × 720, repartido en cuadros, y graba ese lienzo en los mismos
-- pedazos de siempre. Ni la Edge Function, ni el worker, ni la página pública
-- cambian: reciben un video, como antes.
--
-- 1. metropolitano_transmision.camaras: las cámaras al aire, en orden (de 1 a
--    9; la primera sigue en «camara», que es lo que miran la página pública y
--    el worker para saber si hay algo al aire). Una sola cámara es una lista
--    de una.
-- 2. metropolitano_transmision_poner() recibe la lista (p_camaras) y la valida:
--    sin repetidas, hasta 9, todas celulares con la tarea «camara». Sin lista,
--    hace lo de antes con p_camara. Cambiar qué cámaras están al aire abre un
--    tramo nuevo, como cambiar de cámara.
-- 3. La bitácora anota también la lista.

-- ---------------------------------------------------------------- 1. la lista
alter table public.metropolitano_transmision
  add column camaras uuid[] check (camaras is null or cardinality(camaras) between 1 and 9);
comment on column public.metropolitano_transmision.camaras is
  'Las cámaras al aire, en el orden en que se reparten en la pantalla (la primera es también «camara»). Con más de una, la sala de control las graba en pantalla dividida.';
update public.metropolitano_transmision set camaras = array[camara] where camara is not null;
grant select (camaras) on public.metropolitano_transmision to authenticated;

-- ---------------------------------------------------------------- 2. poner al aire
drop function public.metropolitano_transmision_poner(uuid, int, text, text, boolean);
create function public.metropolitano_transmision_poner(
  p_camara uuid, p_retraso_s int, p_prefijo text default null, p_grabador text default null,
  p_solo_retraso boolean default false, p_camaras uuid[] default null)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_lista uuid[];
  v_numero int;
begin
  if not coalesce((select public.soy_admin()), false) then
    raise exception 'Solo administración decide qué sale al aire.' using errcode = '42501';
  end if;
  if p_retraso_s is null or p_retraso_s < 0 or p_retraso_s > 3600 then
    return jsonb_build_object('ok', false, 'error', 'El retraso va de 0 a 60 minutos.');
  end if;
  if coalesce(p_solo_retraso, false) then
    update public.metropolitano_transmision
       set retraso_s = p_retraso_s, cambiado_por = (select auth.uid()), cambiado_en = now()
     where id;
    return jsonb_build_object('ok', true);
  end if;
  v_lista := case when cardinality(p_camaras) > 0 then p_camaras
                  when p_camara is not null then array[p_camara] end;
  if v_lista is not null then
    if cardinality(v_lista) > 9 then
      return jsonb_build_object('ok', false, 'error', 'Caben hasta 9 cámaras a la vez.');
    end if;
    if array_position(v_lista, null) is not null
       or (select count(distinct x) from unnest(v_lista) x) <> cardinality(v_lista) then
      return jsonb_build_object('ok', false, 'error', 'Hay una cámara repetida o vacía en la lista.');
    end if;
    if (select count(*) from public.metropolitano_dispositivos d
         where d.id = any (v_lista) and d.funcion = 'camara') <> cardinality(v_lista) then
      return jsonb_build_object('ok', false, 'error', 'Ese celular no es una cámara.');
    end if;
    select numero into v_numero from public.metropolitano_dispositivos where id = v_lista[1];
    if p_prefijo is null or p_prefijo !~ '^metropolitano/[a-z0-9-]{8,80}$' then
      return jsonb_build_object('ok', false, 'error', 'Falta la carpeta de la grabación.');
    end if;
    if p_grabador is null or p_grabador !~ '^[a-z0-9]{16,40}$' then
      return jsonb_build_object('ok', false, 'error', 'Falta quién graba.');
    end if;
  end if;
  update public.metropolitano_transmision_tramos set termino = now() where termino is null;
  if v_lista is not null then
    insert into public.metropolitano_transmision_tramos (camara, numero, prefijo, grabador)
    values (v_lista[1], v_numero, p_prefijo, p_grabador);
  end if;
  update public.metropolitano_transmision
     set camara = v_lista[1], camaras = v_lista, retraso_s = p_retraso_s,
         grabador = case when v_lista is null then null else p_grabador end,
         cambiado_por = (select auth.uid()), cambiado_en = now()
   where id;
  return jsonb_build_object('ok', true);
end;
$function$;
revoke execute on function public.metropolitano_transmision_poner(uuid, int, text, text, boolean, uuid[]) from public, anon;
grant execute on function public.metropolitano_transmision_poner(uuid, int, text, text, boolean, uuid[]) to authenticated;

-- ---------------------------------------------------------------- 3. la bitácora
drop trigger auditar on public.metropolitano_transmision;
create trigger auditar after update on public.metropolitano_transmision
  for each row execute function interno.auditar('camara', 'camaras', 'retraso_s');
