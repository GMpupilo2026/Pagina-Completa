-- Metropolitano 2026: la lista de inscritos para quien hace el pareo.
--
-- Pedido del dueño (6/12/2026): «haz otra página donde el de pareo pueda
-- descargar la lista de inscritos, que sea en este formato y por torneo»
-- (el formato es el de la lista de Elo de la FCA para Swiss-Manager: ID_No,
-- Name, Sex, Fed, Clubnumber, ClubName, Birthday, Rtg_Nat, Fide_No, Rtg_Int,
-- Title, K). La página es metropolitano-pareo.html.
--
-- QUIÉN: interno.metropolitano_en_equipo() (administración siempre, y quien
-- está en metropolitano_equipo), la misma de la guarda y el portón: quien
-- hace el pareo no tiene por qué administrar el sitio.
--
-- LO QUE VE: el equipo no lee metropolitano_inscripciones, así que la lista
-- sale de esta función con lo justo para el pareo de cada jugador —el código,
-- el nombre (y el de FIDE), el sexo, el año de nacimiento, la federación, el
-- ID FIDE, el título, el Elo estándar y el de blitz, la delegación o el club,
-- los torneos y si el pago está al día (sí o no, no el estado ni el monto)—,
-- de los jugadores con la inscripción activa y el pago no rechazado (la misma
-- regla del Excel para Swiss-Manager de la lista de inscritos). Ni el
-- documento, ni los contactos, ni la fecha de nacimiento entera.
--
-- No reparte permisos, accesos ni dinero: no va a la bitácora de auditoría.
--
-- Ver «La lista para el pareo» en docs/decisiones/cuentas-y-formularios.md.

create or replace function public.metropolitano_pareo_lista()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not coalesce((select interno.metropolitano_en_equipo()), false) then
    raise exception 'Solo administración y el equipo organizador bajan la lista para el pareo.' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'numero', m.numero,
             'nombre', m.nombre, 'apellidos', m.apellidos, 'nombre_fide', m.nombre_fide,
             'sexo', m.sexo, 'nacimiento_anio', extract(year from m.nacimiento)::int,
             'federacion', m.federacion, 'origen', m.origen,
             'fide_id', m.fide_id, 'titulo', m.titulo,
             'elo_estandar', m.elo_estandar, 'elo_blitz', m.elo_blitz,
             'delegacion', m.delegacion, 'club', m.club,
             'torneos', to_jsonb(m.torneos),
             'pago_al_dia', m.pago_estado in ('verificado', 'no_aplica'))
           order by m.numero)
      from public.metropolitano_inscripciones m
     where m.estado = 'activa' and m.rol = 'jugador' and m.pago_estado is distinct from 'rechazado'), '[]'::jsonb);
end;
$$;
revoke execute on function public.metropolitano_pareo_lista() from public, anon;
grant execute on function public.metropolitano_pareo_lista() to authenticated;
