-- Metropolitano 2026: en qué paso se queda la gente que abre el formulario.
--
-- Pedido del dueño (29/11/2026): «contar en qué paso se abandona el
-- formulario, sin datos personales, para saber qué simplificar después».
--
-- Cada visita del formulario lleva un número al azar (crypto.randomUUID, en
-- sessionStorage: se borra al cerrar la pestaña; sin cookies) y anota a qué
-- paso llegó: 1 a 4 son los pasos, 5 es la inscripción enviada. NO se guarda
-- nada de la persona: ni nombre, ni correo, ni IP, ni el navegador; solo el
-- número de la visita, el paso, la forma (una persona, grupo o solo parqueo),
-- el idioma y la hora.
--
-- - public.metropolitano_embudo: una fila por visita y paso (índice único: la
--   misma visita no cuenta dos veces el mismo paso). Nadie la lee ni la
--   escribe directo (sin políticas, sin permisos).
-- - metropolitano_embudo_anotar(): la anota la página, sin cuenta. Calla ante
--   lo inválido; con más de 3000 filas en 10 minutos deja de anotar (que un
--   script no llene la tabla). Cierra con la inscripción (26/12).
-- - metropolitano_embudo_ver(): solo administración; el embudo contado en la
--   base, por forma (la de la última fila de cada visita, que es la que eligió).
--
-- Ver «Dónde se queda la gente» en docs/decisiones/cuentas-y-formularios.md.

create table public.metropolitano_embudo (
  id bigint generated always as identity primary key,
  sesion uuid not null,
  paso smallint not null check (paso between 1 and 5),
  modo text not null check (modo in ('individual', 'grupo', 'parqueo')),
  idioma text not null default 'es' check (idioma in ('es', 'en', 'fr')),
  creado timestamptz not null default now()
);
comment on table public.metropolitano_embudo is
  'Metropolitano 2026: a qué paso del formulario llegó cada visita (1-4; 5 = enviada). Sin datos personales.';
create unique index metropolitano_embudo_una_vez on public.metropolitano_embudo (sesion, paso);
create index metropolitano_embudo_creado on public.metropolitano_embudo (creado);
alter table public.metropolitano_embudo enable row level security;
revoke all on table public.metropolitano_embudo from public, anon, authenticated;

create or replace function public.metropolitano_embudo_anotar(p_sesion uuid, p_paso int, p_modo text, p_idioma text)
returns void
language plpgsql
security definer
set search_path to 'public'
as $function$
begin
  if p_sesion is null or p_paso is null or p_paso not between 1 and 5 or coalesce(p_modo, '') not in ('individual', 'grupo', 'parqueo') then
    return;
  end if;
  if (now() at time zone 'America/Costa_Rica')::date > date '2026-12-26' then
    return;
  end if;
  if (select count(*) from public.metropolitano_embudo where creado > now() - interval '10 minutes') > 3000 then
    return;
  end if;
  insert into public.metropolitano_embudo (sesion, paso, modo, idioma)
  values (p_sesion, p_paso::smallint, p_modo, case when p_idioma in ('en', 'fr') then p_idioma else 'es' end)
  on conflict (sesion, paso) do nothing;
end;
$function$;
revoke execute on function public.metropolitano_embudo_anotar(uuid, int, text, text) from public;
grant execute on function public.metropolitano_embudo_anotar(uuid, int, text, text) to anon, authenticated;

create or replace function public.metropolitano_embudo_ver()
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $function$
begin
  if not coalesce(public.soy_admin(), false) then
    raise exception 'Solo administración ve el embudo del formulario.' using errcode = '42501';
  end if;
  return (
    with visitas as (
      select e.sesion, max(e.paso) hasta, (array_agg(e.modo order by e.paso desc))[1] modo,
             bool_or(e.paso between 2 and 4) por_pasos, min(e.creado) desde
        from public.metropolitano_embudo e
       group by e.sesion),
    porModo as (
      select v.modo, count(*) visitas,
             count(*) filter (where v.hasta >= 2) p2, count(*) filter (where v.hasta >= 3) p3,
             count(*) filter (where v.hasta >= 4) p4, count(*) filter (where v.hasta = 5) enviadas,
             count(*) filter (where v.por_pasos) por_pasos
        from visitas v
       group by v.modo)
    select jsonb_build_object(
      'modos', coalesce((select jsonb_agg(to_jsonb(m) order by m.visitas desc) from porModo m), '[]'::jsonb),
      'desde', (select min(desde) from visitas),
      'ultimos7', (select count(*) from visitas where desde > now() - interval '7 days'))
  );
end;
$function$;
revoke execute on function public.metropolitano_embudo_ver() from public, anon;
grant execute on function public.metropolitano_embudo_ver() to authenticated;
