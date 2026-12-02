-- Las visitas de un torneo de «Torneos en Pareo Integral», sumadas entre
-- torneos-pareo.html (en Ajedrez Integral) y la clasificación incrustada en
-- la página de un club (/incrustar/<id>). Lo pidió el dueño del sitio el
-- 24/11/2026: «que se cuenten las visitas en ambos lugares y que se
-- comparta». Las ve solo quien organiza (con la clave del torneo, por la
-- Edge Function pareo-publicar, accion "visitas"); el público no ve ningún
-- número.
--
-- UNA PERSONA POR DÍA, SIN GUARDAR SU IP. No hay cuenta ni cookie: la base
-- arma una huella con la IP y el navegador (user-agent) que trae el pedido,
-- mezclados con una sal al azar del día (hora de Costa Rica). Se guarda solo
-- la huella. La sal del día anterior se borra con la primera visita del día
-- siguiente, así que pasada la medianoche nadie —ni quien administra la
-- base— puede volver a armar la huella de una IP: los números quedan, la
-- persona no. Quien entra a las dos páginas el mismo día cuenta una vez en
-- el total (la huella es la misma) y una vez en cada página.
--
-- EL FRENO: cualquiera puede llamar a la función sin cuenta, y cambiando el
-- navegador (el user-agent) a propósito cada llamada sería una fila nueva.
-- Por eso cada fila lleva también `red` (la IP sola, con la misma sal del
-- día) y una conexión suma como mucho 500 filas al día entre todos los
-- torneos. Un laboratorio de colegio sale a internet por una sola IP: 40
-- computadoras mirando 5 torneos son 200, lejos del tope. Quien cambie de IP
-- a propósito todavía puede inflar el número; es un dato para quien
-- organiza, no un premio.
--
-- `sitio` es el nombre del dominio de la página que incrusta (lo que dice el
-- navegador en document.referrer); no se le cree más que eso, se limpia
-- y la pantalla lo pinta como texto.
--
-- Ver «Las visitas de un torneo, sumadas entre Ajedrez Integral y la página
-- que lo incrusta» en docs/decisiones/juegos-y-torneos.md.

create table interno.pareo_visitas (
  torneo_id uuid not null references public.pareo_publicados(id) on delete cascade,
  dia date not null,
  origen text not null check (origen in ('sitio', 'incrustado')),
  sitio text not null default '' check (char_length(sitio) <= 100),
  huella text not null check (huella ~ '^[0-9a-f]{64}$'),
  red text not null check (red ~ '^[0-9a-f]{64}$'),
  primary key (torneo_id, dia, origen, huella)
);
create index pareo_visitas_red_idx on interno.pareo_visitas (dia, red);
comment on table interno.pareo_visitas is
  'Visitas de un torneo publicado de Pareo Integral: una fila por persona, día y página (origen). La huella mezcla IP y navegador con la sal del día, que se borra al día siguiente: no se puede volver a la IP. La escribe solo public.pareo_contar_visita y la lee public.pareo_visitas_resumen.';

create table interno.pareo_visitas_sal (
  dia date primary key,
  sal text not null
);
comment on table interno.pareo_visitas_sal is
  'La sal de las huellas de pareo_visitas, una por día (hora de Costa Rica). Solo existe la de hoy: la de ayer la borra la primera visita del día.';

alter table interno.pareo_visitas enable row level security;
alter table interno.pareo_visitas_sal enable row level security;
revoke all on interno.pareo_visitas, interno.pareo_visitas_sal from public, anon, authenticated;

-- Contar una visita: la llama la página (sin cuenta), una vez por pestaña.
-- No devuelve nada, ni siquiera si contó: el público no ve números.
create or replace function public.pareo_contar_visita(p_torneo uuid, p_origen text, p_sitio text default '')
returns void
language plpgsql security definer set search_path = '' as $$
declare
  cab jsonb := coalesce(nullif(current_setting('request.headers', true), '')::jsonb, '{}'::jsonb);
  v_ip text := nullif(btrim(coalesce(
                 cab->>'cf-connecting-ip',
                 cab->>'x-real-ip',
                 split_part(cab->>'x-forwarded-for', ',', 1))), '');
  v_ua text := left(coalesce(cab->>'user-agent', ''), 400);
  v_dia date := (now() at time zone 'America/Costa_Rica')::date;
  v_origen text := coalesce(p_origen, '');
  v_sitio text := lower(left(btrim(coalesce(p_sitio, '')), 100));
  v_sal text;
  v_red text;
begin
  -- Sin IP no hay persona que reconocer (un pedido desde la propia base).
  if v_ip is null or p_torneo is null or v_origen not in ('sitio', 'incrustado') then
    return;
  end if;
  -- Solo los torneos que el público puede ver.
  if not exists (select 1 from public.pareo_publicados where id = p_torneo and not oculto) then
    return;
  end if;
  if v_origen = 'sitio' or v_sitio !~ '^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$' then
    v_sitio := '';
  end if;

  insert into interno.pareo_visitas_sal (dia, sal)
    values (v_dia, encode(extensions.gen_random_bytes(32), 'hex'))
    on conflict (dia) do nothing;
  delete from interno.pareo_visitas_sal where dia < v_dia;
  select sal into v_sal from interno.pareo_visitas_sal where dia = v_dia;
  v_red := encode(extensions.digest(v_sal || '|' || v_ip, 'sha256'), 'hex');

  -- El freno: 500 filas por conexión al día, entre todos los torneos.
  if (select count(*) from interno.pareo_visitas where dia = v_dia and red = v_red) >= 500 then
    return;
  end if;

  insert into interno.pareo_visitas (torneo_id, dia, origen, sitio, huella, red)
    values (p_torneo, v_dia, v_origen, v_sitio,
            encode(extensions.digest(v_sal || '|' || v_ip || '|' || v_ua, 'sha256'), 'hex'), v_red)
    on conflict do nothing;
end;
$$;
revoke all on function public.pareo_contar_visita(uuid, text, text) from public;
grant execute on function public.pareo_contar_visita(uuid, text, text) to anon, authenticated;

-- El resumen para quien organiza. Lo llama solo la Edge Function
-- pareo-publicar (clave de servicio) después de mirar la clave del torneo.
--   total:      personas-día entre las dos páginas (quien vio las dos el
--               mismo día cuenta una vez);
--   hoy:        personas de hoy, entre las dos;
--   sitio:      personas-día en Ajedrez Integral;
--   incrustado: personas-día en otras páginas;
--   paginas:    las diez páginas que más lo mostraron [{sitio, visitas}]
--               (sitio '' = el navegador no dijo cuál).
create or replace function public.pareo_visitas_resumen(p_torneo uuid)
returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'total', (select count(*) from (select distinct dia, huella from interno.pareo_visitas where torneo_id = p_torneo) x),
    'hoy', (select count(distinct huella) from interno.pareo_visitas
              where torneo_id = p_torneo and dia = (now() at time zone 'America/Costa_Rica')::date),
    'sitio', (select count(*) from interno.pareo_visitas where torneo_id = p_torneo and origen = 'sitio'),
    'incrustado', (select count(*) from interno.pareo_visitas where torneo_id = p_torneo and origen = 'incrustado'),
    'paginas', coalesce((
      select jsonb_agg(jsonb_build_object('sitio', s.sitio, 'visitas', s.n) order by s.n desc, s.sitio)
      from (select sitio, count(*) as n from interno.pareo_visitas
              where torneo_id = p_torneo and origen = 'incrustado'
              group by sitio order by count(*) desc, sitio limit 10) s), '[]'::jsonb)
  );
$$;
revoke all on function public.pareo_visitas_resumen(uuid) from public, anon, authenticated;
grant execute on function public.pareo_visitas_resumen(uuid) to service_role;
