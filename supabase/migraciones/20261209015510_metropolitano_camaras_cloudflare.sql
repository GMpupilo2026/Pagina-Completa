-- Metropolitano 2026: las cámaras pasan de LiveKit a Cloudflare Realtime.
--
-- El 9/12/2026 se vio que el plan gratis de LiveKit no alcanza para el
-- torneo: graba 60 minutos al mes (el torneo pide unos 1500) y conecta 5000
-- minutos (8 cámaras 25 horas son unos 12 000). El dueño eligió no pagar el
-- plan de 50 dólares y hacerlo con Cloudflare Realtime (gratis hasta 1000 GB
-- al mes; el torneo gasta unos 150) y con la grabación hecha por la
-- computadora de la sala de control, que sube los pedazos a la misma cubeta
-- de R2. Ver «Las cámaras del torneo» en
-- docs/decisiones/cuentas-y-formularios.md.
--
-- 1. LA SEÑAL DE CADA CÁMARA: en Cloudflare, cada celular publica su video en
--    una sesión, y quien mira tiene que saber cuál. metropolitano_camaras_senal
--    guarda la sesión de cada cámara y cuándo dio señal por última vez (el
--    celular la renueva cada 20 segundos). Nadie la lee ni la escribe desde
--    afuera: la escribe metropolitano_camara_senal() (solo el celular cámara,
--    con la sesión viva) y la lee metropolitano_camaras_senales() (solo
--    administración y el equipo), que llama la Edge Function.
-- 2. QUIÉN GRABA: ya no graba LiveKit sino el navegador de la sala de control
--    que puso la cámara al aire. Cada navegador inventa su número de
--    grabador; al poner una cámara al aire se anota en el tramo, y la Edge
--    Function solo acepta pedazos de ese grabador
--    (metropolitano_transmision_grabando). Así, si hay dos computadoras con la
--    sala de control abierta, no suben las dos. La columna egress_id (el
--    número de la grabación de LiveKit) pasa a llamarse grabador.

-- ---------------------------------------------------------------- 1. la señal de cada cámara
create table public.metropolitano_camaras_senal (
  dispositivo uuid primary key references public.metropolitano_dispositivos (id) on delete cascade,
  sesion text not null check (sesion ~ '^[A-Za-z0-9_-]{8,120}$'),
  al_dia timestamptz not null default now()
);
comment on table public.metropolitano_camaras_senal is
  'La sesión de Cloudflare Realtime donde publica cada cámara del Metropolitano y cuándo dio señal por última vez. Solo la tocan metropolitano_camara_senal() y metropolitano_camaras_senales().';
alter table public.metropolitano_camaras_senal enable row level security;
revoke all on public.metropolitano_camaras_senal from public, anon, authenticated;

-- El celular cámara anota (o renueva) la sesión donde está publicando.
create or replace function public.metropolitano_camara_senal(p_sesion text)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_id uuid;
begin
  if not coalesce((select interno.metropolitano_dispositivo_puede('camara')), false) then
    raise exception 'Este celular no es una cámara del Metropolitano.' using errcode = '42501';
  end if;
  if p_sesion is null or p_sesion !~ '^[A-Za-z0-9_-]{8,120}$' then
    return jsonb_build_object('ok', false, 'error', 'Sesión inválida.');
  end if;
  select id into v_id from public.metropolitano_dispositivos where persona_id = (select auth.uid());
  insert into public.metropolitano_camaras_senal (dispositivo, sesion, al_dia)
  values (v_id, p_sesion, now())
  on conflict (dispositivo) do update set sesion = excluded.sesion, al_dia = excluded.al_dia;
  return jsonb_build_object('ok', true);
end;
$function$;
revoke execute on function public.metropolitano_camara_senal(text) from public, anon;
grant execute on function public.metropolitano_camara_senal(text) to authenticated;

-- Las cámaras con señal (renovada hace menos de 75 segundos), para la sala de
-- control. Solo administración y el equipo; un celular cámara no ve a las demás.
create or replace function public.metropolitano_camaras_senales()
returns jsonb
language plpgsql
stable security definer
set search_path to ''
as $function$
begin
  if coalesce((select interno.metropolitano_dispositivo_puede('camara')), false)
     or not coalesce((select public.soy_admin()) or (select interno.metropolitano_en_equipo()), false) then
    raise exception 'Solo la organización del Metropolitano mira las cámaras.' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', d.id, 'numero', d.numero, 'nombre', d.nombre, 'sesion', s.sesion) order by d.numero)
      from public.metropolitano_camaras_senal s
      join public.metropolitano_dispositivos d on d.id = s.dispositivo
     where d.funcion = 'camara' and d.activo and s.al_dia > now() - interval '75 seconds'), '[]'::jsonb);
end;
$function$;
revoke execute on function public.metropolitano_camaras_senales() from public, anon;
grant execute on function public.metropolitano_camaras_senales() to authenticated;

-- ---------------------------------------------------------------- 2. quién graba
alter table public.metropolitano_transmision rename column egress_id to grabador;
alter table public.metropolitano_transmision_tramos rename column egress_id to grabador;
comment on column public.metropolitano_transmision.grabador is
  'El número que inventó el navegador de la sala de control que puso la cámara al aire: solo ese sube los pedazos.';
comment on column public.metropolitano_transmision_tramos.grabador is
  'El navegador de la sala de control que graba este tramo (ver metropolitano_transmision.grabador).';
comment on table public.metropolitano_transmision_tramos is
  'Cada vez que una cámara sale al aire, la sala de control la graba en una carpeta nueva de R2 (prefijo). El worker arma la transmisión pública con los tramos, según el retraso.';
-- La sala de control necesita saber si ella es la que graba.
grant select (grabador) on public.metropolitano_transmision to authenticated;

drop function public.metropolitano_transmision_poner(uuid, int, text, text, boolean);
create function public.metropolitano_transmision_poner(
  p_camara uuid, p_retraso_s int, p_prefijo text default null, p_grabador text default null, p_solo_retraso boolean default false)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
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
  if p_camara is not null then
    select numero into v_numero from public.metropolitano_dispositivos where id = p_camara and funcion = 'camara';
    if not found then
      return jsonb_build_object('ok', false, 'error', 'Ese celular no es una cámara.');
    end if;
    if p_prefijo is null or p_prefijo !~ '^metropolitano/[a-z0-9-]{8,80}$' then
      return jsonb_build_object('ok', false, 'error', 'Falta la carpeta de la grabación.');
    end if;
    if p_grabador is null or p_grabador !~ '^[a-z0-9]{16,40}$' then
      return jsonb_build_object('ok', false, 'error', 'Falta quién graba.');
    end if;
  end if;
  update public.metropolitano_transmision_tramos set termino = now() where termino is null;
  if p_camara is not null then
    insert into public.metropolitano_transmision_tramos (camara, numero, prefijo, grabador)
    values (p_camara, v_numero, p_prefijo, p_grabador);
  end if;
  update public.metropolitano_transmision
     set camara = p_camara, retraso_s = p_retraso_s, grabador = case when p_camara is null then null else p_grabador end,
         cambiado_por = (select auth.uid()), cambiado_en = now()
   where id;
  return jsonb_build_object('ok', true);
end;
$function$;
revoke execute on function public.metropolitano_transmision_poner(uuid, int, text, text, boolean) from public, anon;
grant execute on function public.metropolitano_transmision_poner(uuid, int, text, text, boolean) to authenticated;

-- La carpeta del tramo al aire, solo si quien pregunta es administración y su
-- navegador es el grabador anotado; si no, null (la Edge Function rechaza el pedazo).
create or replace function public.metropolitano_transmision_grabando(p_grabador text)
returns text
language sql
stable security definer
set search_path to ''
as $function$
  select x.prefijo
    from public.metropolitano_transmision_tramos x
   where coalesce((select public.soy_admin()), false)
     and x.termino is null
     and p_grabador is not null
     and x.grabador = p_grabador
   order by x.empezo desc
   limit 1;
$function$;
revoke execute on function public.metropolitano_transmision_grabando(text) from public, anon;
grant execute on function public.metropolitano_transmision_grabando(text) to authenticated;
