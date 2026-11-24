-- Las visitas a los resultados de un evento de Pareo Integral, contadas en
-- un solo número aunque se vean en dos sitios a la vez.
--
-- Lo pidió el dueño para el Metropolitano 2026: los resultados se ven en la
-- página de la FCA (fcacostarica.com, un <iframe>) y en torneos-en-vivo.html
-- (el mismo <iframe>), y las visitas de cualquiera de las dos cuentan para
-- las dos. Como las dos muestran la misma página (/incrustar/evento/<id>, la
-- arma worker.js), cada vez que alguien la abre el navegador se la pide a
-- NUESTRO servidor, sea cual sea la página que la contiene: el worker suma
-- una visita y pinta el total.
--
-- El evento es el grupo que se publica junto: mismo organizador, misma fecha
-- de inicio y mismo nombre de evento (`clave`). Así cualquiera de sus torneos
-- suma al mismo número, aunque cada sitio haya pegado el código de otra
-- categoría.
--
-- Es un contador público, sin datos de nadie: no guarda la IP ni el
-- navegador, solo el día (hora de Costa Rica) y el sitio que mostró la página
-- (el host del Referer, que el navegador manda de todos modos). Por eso
-- public.pareo_sumar_visita la puede llamar anon: la llama el worker con la
-- clave pública. Que alguien lo infle llamándola a mano se acepta (no reparte
-- permisos, accesos ni dinero, así que no va a la bitácora); lo que no puede
-- es inventar eventos: la clave sale de una fila de pareo_publicados.
--
-- Ver «Los resultados de un evento en dos sitios, con las visitas juntas» en
-- docs/decisiones/juegos-y-torneos.md.

create table public.pareo_visitas (
  clave text not null check (char_length(clave) <= 400),
  dia date not null,
  origen text not null check (origen ~ '^[a-z0-9.-]{1,80}$'),
  visitas integer not null default 0 check (visitas >= 0),
  primary key (clave, dia, origen)
);

comment on table public.pareo_visitas is
  'Visitas a /incrustar/evento/<id> (los resultados de un evento de Pareo Integral), por evento, día de Costa Rica y sitio que la mostró. Se escribe solo con public.pareo_sumar_visita. Ver docs/decisiones/juegos-y-torneos.md.';
comment on column public.pareo_visitas.clave is
  'El evento: organizador|fecha de inicio|nombre del evento (o el id del torneo si no tiene organizador). La arma interno.pareo_clave_evento.';
comment on column public.pareo_visitas.origen is
  'El host del sitio que mostró la página (fcacostarica.com, ajedrez-integral.com…), o «directo» si se abrió sola.';

alter table public.pareo_visitas enable row level security;
revoke all on public.pareo_visitas from anon, authenticated;
-- Sin políticas: nadie la lee ni la escribe directo. Se suma con
-- public.pareo_sumar_visita y se lee con public.pareo_visitas_total y
-- public.pareo_visitas_detalle.

-- La clave del evento de un torneo publicado (y visible).
create function interno.pareo_clave_evento(p_torneo uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case when p.organizador_id is null then p.id::text
              else p.organizador_id::text || '|' || coalesce(p.fecha::text, '') || '|' || p.evento end
  from public.pareo_publicados p
  where p.id = p_torneo and not p.oculto
$$;
revoke execute on function interno.pareo_clave_evento(uuid) from public, anon, authenticated;

-- Suma una visita y devuelve el total del evento (todos los sitios, todos
-- los días). Con un torneo que no existe o está oculto devuelve null y no
-- anota nada.
create function public.pareo_sumar_visita(p_torneo uuid, p_origen text)
returns bigint
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_clave text := interno.pareo_clave_evento(p_torneo);
  v_origen text := lower(coalesce(p_origen, ''));
begin
  if v_clave is null then
    return null;
  end if;
  if v_origen !~ '^[a-z0-9.-]{1,80}$' then
    v_origen := 'otro';
  end if;
  insert into public.pareo_visitas as v (clave, dia, origen, visitas)
  values (v_clave, (now() at time zone 'America/Costa_Rica')::date, v_origen, 1)
  on conflict (clave, dia, origen) do update set visitas = v.visitas + 1;
  return (select coalesce(sum(visitas), 0) from public.pareo_visitas where clave = v_clave);
end
$$;
revoke all on function public.pareo_sumar_visita(uuid, text) from public;
grant execute on function public.pareo_sumar_visita(uuid, text) to anon, authenticated;

-- El total del evento, sin sumar (para cuando la página se vuelve a pedir
-- sola cada minuto: eso no es otra visita).
create function public.pareo_visitas_total(p_torneo uuid)
returns bigint
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(sum(v.visitas), 0)
  from public.pareo_visitas v
  where v.clave = interno.pareo_clave_evento(p_torneo)
$$;
revoke all on function public.pareo_visitas_total(uuid) from public;
grant execute on function public.pareo_visitas_total(uuid) to anon, authenticated;

-- El desglose por sitio y día: solo quien administra.
create function public.pareo_visitas_detalle(p_torneo uuid)
returns table (dia date, origen text, visitas integer)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not coalesce((select public.soy_admin()), false) then
    raise exception 'Solo quien administra ve el desglose de las visitas.' using errcode = '42501';
  end if;
  return query
    select v.dia, v.origen, v.visitas
    from public.pareo_visitas v
    where v.clave = interno.pareo_clave_evento(p_torneo)
    order by v.dia desc, v.visitas desc;
end
$$;
revoke all on function public.pareo_visitas_detalle(uuid) from public, anon;
grant execute on function public.pareo_visitas_detalle(uuid) to authenticated;
