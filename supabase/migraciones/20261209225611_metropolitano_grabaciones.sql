-- Las cámaras del Metropolitano: revisar la grabación.
--
-- Lo que sale al aire queda grabado en la cubeta privada de R2 (una carpeta
-- por tramo) y se borra a los 3 días. Para revisar algo (una jugada en
-- disputa, qué pasó en una mesa), administración lo mira en
-- metropolitano-grabacion.html. La cubeta solo la lee el worker; el worker le
-- pregunta a la base, con el token de quien pide, qué tramos hay, y la base
-- contesta solo a administración.
--
-- 1. metropolitano_transmision_tramos.numeros: qué cámaras salieron en ese
--    tramo, en orden (en pantalla dividida, varias). Lo anota
--    metropolitano_transmision_poner() al abrir el tramo.
-- 2. metropolitano_grabaciones(): los tramos de los últimos 4 días, con su
--    carpeta. Solo administración (y con los dos pasos: va por PostgREST).

-- ---------------------------------------------------------------- 1. qué cámaras salieron
alter table public.metropolitano_transmision_tramos add column numeros int[];
comment on column public.metropolitano_transmision_tramos.numeros is
  'Los números de las cámaras que salieron en este tramo, en el orden de la pantalla (en pantalla dividida, varias). Lo anota metropolitano_transmision_poner().';
update public.metropolitano_transmision_tramos set numeros = array[numero] where numero is not null;
grant select (numeros) on public.metropolitano_transmision_tramos to authenticated;

create or replace function public.metropolitano_transmision_poner(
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
    insert into public.metropolitano_transmision_tramos (camara, numero, numeros, prefijo, grabador)
    values (v_lista[1], v_numero,
            (select array_agg(d.numero order by array_position(v_lista, d.id))
               from public.metropolitano_dispositivos d where d.id = any (v_lista)),
            p_prefijo, p_grabador);
  end if;
  update public.metropolitano_transmision
     set camara = v_lista[1], camaras = v_lista, retraso_s = p_retraso_s,
         grabador = case when v_lista is null then null else p_grabador end,
         cambiado_por = (select auth.uid()), cambiado_en = now()
   where id;
  return jsonb_build_object('ok', true);
end;
$function$;

-- ---------------------------------------------------------------- 2. la lista de grabaciones
create or replace function public.metropolitano_grabaciones()
returns jsonb
language plpgsql
stable security definer
set search_path to ''
as $function$
begin
  if not coalesce((select public.soy_admin()), false) then
    raise exception 'Solo administración revisa la grabación.' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', x.id, 'prefijo', x.prefijo, 'numeros', coalesce(x.numeros, array[x.numero]),
             'empezo', x.empezo, 'termino', x.termino) order by x.empezo desc)
      from public.metropolitano_transmision_tramos x
     where x.empezo > now() - interval '4 days'), '[]'::jsonb);
end;
$function$;
revoke execute on function public.metropolitano_grabaciones() from public, anon;
grant execute on function public.metropolitano_grabaciones() to authenticated;
