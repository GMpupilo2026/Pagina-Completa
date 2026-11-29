-- Metropolitano 2026: el correo del día antes y la encuesta de satisfacción.
--
-- Pedidos del dueño (28/11/2026): «correo de "nos vemos mañana" a todos los
-- inscritos un día o dos antes» y «encuesta corta de satisfacción al
-- terminar, para mejorar la edición 2027» (el certificado de participación se
-- arma en la página y no toca la base).
--
-- 1. El correo del día antes: desde el 24 de diciembre a las 8:00 (hora de
--    Costa Rica) hasta que empieza el torneo, a quien mandó cada envío activo
--    (sin el pago rechazado). previo_enviado_en en su fila;
--    metropolitano_previo_tomar() los toma de a 20 y la Edge Function
--    metropolitano-correo los manda en su vuelta de cada 10 minutos.
-- 2. La encuesta: metropolitano_encuesta, una respuesta por envío (la de quien
--    lo mandó, con el enlace secreto de «Mi inscripción»); se puede cambiar
--    hasta el 15 de enero. metropolitano_encuesta_responder() valida el enlace
--    y las respuestas; metropolitano_encuesta_resultados() se la da solo a
--    administración. La invitación sale el 30 de diciembre desde las 18:00
--    (encuesta_enviado_en, metropolitano_encuesta_tomar()).
--
-- Ver «El correo del día antes, el certificado y la encuesta» en
-- docs/decisiones/cuentas-y-formularios.md.

alter table public.metropolitano_inscripciones
  add column previo_enviado_en timestamptz,
  add column encuesta_enviado_en timestamptz;

-- ---------------------------------------------------------------- 1. el correo del día antes
create or replace function public.metropolitano_previo_tomar()
 returns jsonb
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  v jsonb;
begin
  if now() < timestamptz '2026-12-24 08:00:00-06' or now() >= timestamptz '2026-12-26 08:00:00-06' then
    return '[]'::jsonb;
  end if;
  with cand as (
    select p.id from public.metropolitano_inscripciones p
     where p.estado = 'activa' and p.previo_enviado_en is null and p.pago_estado <> 'rechazado'
       and (p.grupo is null or p.es_delegado)
     order by p.numero limit 20
     for update skip locked),
  hechos as (
    update public.metropolitano_inscripciones u set previo_enviado_en = now() from cand where u.id = cand.id returning u.id)
  select coalesce(jsonb_agg(id), '[]'::jsonb) into v from hechos;
  return v;
end;
$function$;
revoke execute on function public.metropolitano_previo_tomar() from public, anon, authenticated;

-- ---------------------------------------------------------------- 2. la encuesta
create table public.metropolitano_encuesta (
  envio uuid primary key references public.metropolitano_inscripciones(id) on delete cascade,
  respuestas jsonb not null check (jsonb_typeof(respuestas) = 'object'),
  comentario text check (comentario is null or char_length(comentario) <= 1500),
  creado timestamptz not null default now(),
  cambiado timestamptz not null default now()
);
alter table public.metropolitano_encuesta enable row level security;
-- Nadie la lee ni la escribe desde afuera: la escriben y la leen sus funciones.
revoke all on public.metropolitano_encuesta from public, anon, authenticated;

create or replace function public.metropolitano_encuesta_responder(p_token text, p_respuestas jsonb, p_comentario text)
 returns jsonb
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  v_envio uuid;
  k text;
  claves constant text[] := array['organizacion', 'sede', 'arbitraje', 'horarios', 'hospedaje', 'alimentacion'];
begin
  select interno.metropolitano_principal(e.inscripcion) into v_envio
    from public.metropolitano_enlaces e where e.token = p_token and coalesce(p_token, '') ~ '^[0-9a-f]{64}$';
  if v_envio is null then
    return jsonb_build_object('ok', false, 'error', 'El enlace no es válido.');
  end if;
  if now() < timestamptz '2026-12-26 00:00:00-06' or now() >= timestamptz '2027-01-16 00:00:00-06' then
    return jsonb_build_object('ok', false, 'error', 'La encuesta se responde del 26 de diciembre al 15 de enero.');
  end if;
  if jsonb_typeof(p_respuestas) is distinct from 'object' then
    return jsonb_build_object('ok', false, 'error', 'Faltan las respuestas.');
  end if;
  for k in select jsonb_object_keys(p_respuestas) loop
    if k = 'volveria' then
      if p_respuestas->>k not in ('si', 'tal_vez', 'no') then return jsonb_build_object('ok', false, 'error', 'Revisa las respuestas.'); end if;
    elsif k = any (claves) then
      if coalesce(p_respuestas->>k, '') !~ '^[1-5]$' then return jsonb_build_object('ok', false, 'error', 'Revisa las respuestas.'); end if;
    else
      return jsonb_build_object('ok', false, 'error', 'Revisa las respuestas.');
    end if;
  end loop;
  if not (p_respuestas ? 'organizacion') then
    return jsonb_build_object('ok', false, 'error', 'Falta calificar la organización.');
  end if;
  if char_length(coalesce(p_comentario, '')) > 1500 then
    return jsonb_build_object('ok', false, 'error', 'El comentario es muy largo (hasta 1500 caracteres).');
  end if;
  insert into public.metropolitano_encuesta (envio, respuestas, comentario)
  values (v_envio, p_respuestas, nullif(btrim(coalesce(p_comentario, '')), ''))
  on conflict (envio) do update set respuestas = excluded.respuestas, comentario = excluded.comentario, cambiado = now();
  return jsonb_build_object('ok', true);
end;
$function$;
revoke execute on function public.metropolitano_encuesta_responder(text, jsonb, text) from public;
grant execute on function public.metropolitano_encuesta_responder(text, jsonb, text) to anon, authenticated;

-- Lo que ya respondió el envío (para que la página lo muestre y se pueda cambiar).
create or replace function public.metropolitano_encuesta_mia(p_token text)
 returns jsonb
 language sql
 stable security definer
 set search_path to ''
as $function$
  select jsonb_build_object('respuestas', q.respuestas, 'comentario', q.comentario)
    from public.metropolitano_enlaces e
    join public.metropolitano_encuesta q on q.envio = interno.metropolitano_principal(e.inscripcion)
   where e.token = p_token and coalesce(p_token, '') ~ '^[0-9a-f]{64}$';
$function$;
revoke execute on function public.metropolitano_encuesta_mia(text) from public;
grant execute on function public.metropolitano_encuesta_mia(text) to anon, authenticated;

create or replace function public.metropolitano_encuesta_resultados()
 returns jsonb
 language plpgsql
 stable security definer
 set search_path to ''
as $function$
begin
  if not coalesce((select public.soy_admin()), false) then
    raise exception 'Solo administración ve la encuesta.' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'respuestas', (select count(*) from public.metropolitano_encuesta),
    'promedios', (select coalesce(jsonb_object_agg(x.k, jsonb_build_object('promedio', x.p, 'n', x.n)), '{}'::jsonb)
                    from (select r.k, round(avg(r.v::numeric), 2) p, count(*) n from public.metropolitano_encuesta q, jsonb_each_text(q.respuestas) as r(k, v)
                           where r.k <> 'volveria' group by r.k) x),
    'volveria', (select coalesce(jsonb_object_agg(v, n), '{}'::jsonb) from (select q.respuestas->>'volveria' v, count(*) n from public.metropolitano_encuesta q
                    where q.respuestas ? 'volveria' group by 1) x),
    'comentarios', (select coalesce(jsonb_agg(jsonb_build_object('codigo', 'MET-' || lpad(m.numero::text, 4, '0'), 'quien', coalesce(m.delegacion, m.nombre || ' ' || m.apellidos),
                       'comentario', q.comentario, 'cambiado', q.cambiado) order by q.cambiado desc), '[]'::jsonb)
                    from public.metropolitano_encuesta q join public.metropolitano_inscripciones m on m.id = q.envio where q.comentario is not null));
end;
$function$;
revoke execute on function public.metropolitano_encuesta_resultados() from public, anon;
grant execute on function public.metropolitano_encuesta_resultados() to authenticated;

-- La invitación a la encuesta: el 30 de diciembre desde las 18:00, a quien mandó cada envío activo.
create or replace function public.metropolitano_encuesta_tomar()
 returns jsonb
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  v jsonb;
begin
  if now() < timestamptz '2026-12-30 18:00:00-06' or now() >= timestamptz '2027-01-10 00:00:00-06' then
    return '[]'::jsonb;
  end if;
  with cand as (
    select p.id from public.metropolitano_inscripciones p
     where p.estado = 'activa' and p.encuesta_enviado_en is null and p.pago_estado <> 'rechazado'
       and (p.grupo is null or p.es_delegado) and p.rol <> 'parqueo'
     order by p.numero limit 20
     for update skip locked),
  hechos as (
    update public.metropolitano_inscripciones u set encuesta_enviado_en = now() from cand where u.id = cand.id returning u.id)
  select coalesce(jsonb_agg(id), '[]'::jsonb) into v from hechos;
  return v;
end;
$function$;
revoke execute on function public.metropolitano_encuesta_tomar() from public, anon, authenticated;
