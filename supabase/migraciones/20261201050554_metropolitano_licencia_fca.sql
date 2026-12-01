-- Metropolitano 2026: el aviso de los jugadores nacionales sin licencia de la FCA.
--
-- Pedido del dueño (30/11/2026): «que cuando se inscriban al Metropolitano nos
-- dé el aviso si alguien no tiene licencia», «solo si es nacional».
--
-- La licencia la publica ajedrezcostarica.com en su Clasificación Nacional:
-- cada jugador trae `"active":true|false` («Con licencia» / «Sin licencia»,
-- «El jugador no cuenta con una licencia activa de la FCA»). Ese sitio no
-- manda CORS, así que lo lee la Edge Function metropolitano-correo, la que ya
-- despierta la base apenas entra una inscripción y cada 10 minutos. Pregunta
-- por el ID FIDE (`national-rating?name=<id>` trae a ese jugador y a nadie
-- más), nunca por el nombre: hay homónimos.
--
-- Quién se revisa: jugador, activo, con ID FIDE y de la federación CRC (o sin
-- federación y que viene de Costa Rica). Los de otros países no necesitan la
-- licencia de la FCA; los nacionales sin ID FIDE no se pueden buscar sin
-- adivinar, y la lista ya los marca «Sin ID FIDE: tramitarlo».
--
-- licencia_fca: 'con', 'sin' o 'no_aparece' (el ID no está en la lista de la
-- FCA). NULL es «todavía no se revisó» (o no se pudo: licencia_error dice
-- por qué). Quien no tenía licencia se vuelve a revisar cada 6 horas, para
-- que el aviso se quite solo cuando la pague. Ver «La licencia de la FCA de
-- los jugadores nacionales» en docs/decisiones/cuentas-y-formularios.md.

alter table public.metropolitano_inscripciones
  add column licencia_fca text check (licencia_fca in ('con', 'sin', 'no_aparece')),
  add column licencia_revisada_en timestamptz,
  add column licencia_error text,
  add column licencia_tomada timestamptz;

-- Si cambia lo que decide a quién se busca (una corrección), lo leído ya no vale.
create or replace function interno.metropolitano_licencia_reinicia()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.fide_id is distinct from old.fide_id or new.federacion is distinct from old.federacion
     or new.rol is distinct from old.rol or new.origen is distinct from old.origen then
    new.licencia_fca := null;
    new.licencia_revisada_en := null;
    new.licencia_error := null;
  end if;
  return new;
end;
$$;
revoke all on function interno.metropolitano_licencia_reinicia() from public, anon, authenticated;
create trigger metropolitano_licencia_reinicia before update of fide_id, federacion, rol, origen
  on public.metropolitano_inscripciones
  for each row execute function interno.metropolitano_licencia_reinicia();

-- Lo que toca revisar: nunca revisado (o falló hace más de 10 minutos), o sin
-- licencia revisado hace más de 6 horas. Con p_todas (el botón «Revisar las
-- licencias otra vez» de la lista), todos los nacionales no revisados en los
-- últimos 2 minutos.
create or replace function interno.metropolitano_licencia_toca(m public.metropolitano_inscripciones, p_todas boolean)
returns boolean
language sql
stable
set search_path = ''
as $$
  select m.rol = 'jugador' and m.estado = 'activa'
     and coalesce(m.fide_id, '') ~ '^[0-9]{3,12}$'
     and (m.federacion = 'CRC' or (coalesce(m.federacion, '') = '' and m.origen = 'cr'))
     and (m.licencia_tomada is null or m.licencia_tomada < now() - interval '5 minutes')
     and case
           when p_todas then coalesce(m.licencia_revisada_en, '-infinity'::timestamptz) < now() - interval '2 minutes'
           when m.licencia_fca is null then coalesce(m.licencia_revisada_en, '-infinity'::timestamptz) < now() - interval '10 minutes'
           when m.licencia_fca <> 'con' then m.licencia_revisada_en < now() - interval '6 hours'
           else false
         end;
$$;
revoke all on function interno.metropolitano_licencia_toca(public.metropolitano_inscripciones, boolean) from public, anon, authenticated;

-- Tomar lo pendiente (solo la Edge Function, con la clave de servicio), en un
-- solo update: dos llamadas a la vez no buscan al mismo jugador.
create or replace function public.metropolitano_licencias_tomar(p_todas boolean default false, p_limite integer default 10)
returns table (id uuid, fide_id text)
language plpgsql
security definer
set search_path = ''
as $$
begin
  return query
  with pend as (
    select m.id from public.metropolitano_inscripciones m
     where interno.metropolitano_licencia_toca(m, coalesce(p_todas, false))
     order by m.numero
     limit least(greatest(coalesce(p_limite, 10), 1), 40)
     for update skip locked)
  update public.metropolitano_inscripciones m set licencia_tomada = now()
    from pend where m.id = pend.id
  returning m.id, m.fide_id;
end;
$$;
revoke execute on function public.metropolitano_licencias_tomar(boolean, integer) from public, anon, authenticated;
grant execute on function public.metropolitano_licencias_tomar(boolean, integer) to service_role;

-- La base despierta al correo también cuando hay una licencia por revisar
-- (metropolitano_correo_tocar pregunta por aquí antes de llamar).
create or replace function interno.metropolitano_avisos_hay()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.metropolitano_inscripciones p
                  where (p.es_delegado or p.grupo is null) and p.estado = 'activa' and p.confirmacion_en is not null
                    and p.pago_aviso_intentos < 3
                    and interno.metropolitano_pago_envio(p.id) in ('verificado', 'rechazado')
                    and p.pago_aviso_estado is distinct from interno.metropolitano_pago_envio(p.id))
      or exists (select 1 from public.metropolitano_inscripciones p
                  where p.enlace_pedido_en is not null and p.enlace_pedido_en > coalesce(p.enlace_enviado_en, '-infinity'::timestamptz))
      or exists (select 1 from public.metropolitano_inscripciones p
                  where interno.metropolitano_licencia_toca(p, false));
$$;
revoke execute on function interno.metropolitano_avisos_hay() from public, anon, authenticated;
