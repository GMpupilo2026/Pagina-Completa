-- Crear la cuenta de un alumno pide elegir en qué paquete de acceso entra.
--
-- Hasta acá, ninguna puerta de alta (create-student, inscribir-alumno) sumaba
-- al alumno a un paquete: con el acceso exigido, la cuenta nueva entraba y
-- veía la Academia tapada. js/acceso-del-alta.js lo avisaba DESPUÉS de crear
-- la cuenta, y el arreglo dependía de que alguien fuera a Accesos. El 25/11
-- Luis Angel León (alumno de Sebastián Mora) quedó así, y la regla del dueño
-- es: el profesor elige el paquete al crear la cuenta, entre los suyos, y si
-- está lleno no se crea (no se pasa del cupo).
--
-- «Los paquetes de quien da de alta» (interno.paquetes_de_alta): los
-- vigentes hoy (hora de Costa Rica, vigente_hasta incluido) que tengan como
-- titular a esa persona, o cuya academia la tenga de miembro o de
-- supervisora. Quien administra, todos los vigentes. Solo para quien da
-- clase, administra o supervisa: un alumno también es miembro de su academia
-- y no tiene por qué ver los paquetes.
--
-- public.paquetes_para_alta(): lo que pinta la caja de alta. Da nombre,
-- cupos, usados y hasta cuándo, nunca el precio. SECURITY DEFINER porque un
-- profesor no ve paquetes_acceso (puede_ver_paquete() no lo incluye), y
-- pregunta solo por quien llama.
--
-- public.paquete_alta_meter(paquete, alumno, quien): la llaman SOLO las Edge
-- Functions, con la service role (quien llama ya lo comprobaron con el JWT).
-- Con alumno nulo solo revisa (antes de gastar la invitación y de crear la
-- cuenta); con alumno, lo mete. Bloquea la fila del paquete (`for update`)
-- antes de contar, así dos altas a la vez no se pasan del cupo. Un alumno que
-- ya estaba no cuenta dos veces (el reintento de inscribir-alumno).
-- No devuelve error de SQL: devuelve {ok, motivo, error} para que la Edge
-- Function diga el mensaje tal cual.

create or replace function interno.paquetes_de_alta(p_quien uuid)
returns setof uuid
language sql
stable
security definer
set search_path = public
as $$
  select p.id
    from public.paquetes_acceso p
   where p_quien is not null
     and p.vigente_desde <= (now() at time zone 'America/Costa_Rica')::date
     and p.vigente_hasta >= (now() at time zone 'America/Costa_Rica')::date
     and exists (select 1 from public.profiles yo
                  where yo.id = p_quien
                    and (yo.role = 'profesor' or coalesce(yo.is_admin, false) or coalesce(yo.es_supervisor, false)))
     and (
       coalesce((select yo.is_admin from public.profiles yo where yo.id = p_quien), false)
       or p.titular_id = p_quien
       or exists (select 1 from public.academia_miembros m
                   where m.academia_id = p.academia_id and m.persona_id = p_quien)
       or exists (select 1 from public.academias a
                   where a.id = p.academia_id and a.supervisor_id = p_quien)
     );
$$;

revoke execute on function interno.paquetes_de_alta(uuid) from public, anon, authenticated;

create or replace function public.paquetes_para_alta()
returns table (id uuid, nombre text, cupos integer, usados integer, vigente_hasta date)
language sql
stable
security definer
set search_path = public
as $$
  select p.id, p.nombre, p.cupos,
         (select count(*)::integer from public.paquete_alumnos pa where pa.paquete_id = p.id),
         p.vigente_hasta
    from public.paquetes_acceso p
   where p.id in (select interno.paquetes_de_alta((select auth.uid())))
   order by p.nombre;
$$;

revoke execute on function public.paquetes_para_alta() from public, anon;
grant execute on function public.paquetes_para_alta() to authenticated;

create or replace function public.paquete_alta_meter(p_paquete uuid, p_alumno uuid, p_quien uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_p public.paquetes_acceso;
  v_usados integer;
  v_ya boolean := false;
begin
  if p_paquete is null then
    return jsonb_build_object('ok', false, 'motivo', 'sin_paquete',
      'error', 'Elige en qué paquete de acceso entra el alumno.');
  end if;

  -- El candado: dos altas a la vez esperan su turno antes de contar.
  select * into v_p from public.paquetes_acceso where id = p_paquete for update;
  if v_p.id is null or not exists (select 1 from interno.paquetes_de_alta(p_quien) x where x = p_paquete) then
    return jsonb_build_object('ok', false, 'motivo', 'no_es_tuyo',
      'error', 'Ese paquete ya no está vigente o no es de tu academia. Vuelve a abrir la caja y elige otro.');
  end if;

  if p_alumno is not null then
    v_ya := exists (select 1 from public.paquete_alumnos pa
                     where pa.paquete_id = p_paquete and pa.alumno_id = p_alumno);
  end if;

  select count(*) into v_usados from public.paquete_alumnos pa where pa.paquete_id = p_paquete;
  if not v_ya and v_usados >= v_p.cupos then
    return jsonb_build_object('ok', false, 'motivo', 'lleno', 'usados', v_usados, 'cupos', v_p.cupos,
      'error', format('El paquete «%s» está lleno (%s de %s cupos). Pídele a administración más cupos antes de crear la cuenta.',
                      v_p.nombre, v_usados, v_p.cupos));
  end if;

  if p_alumno is not null and not v_ya then
    if not exists (select 1 from public.profiles pr where pr.id = p_alumno and pr.role = 'alumno') then
      return jsonb_build_object('ok', false, 'motivo', 'no_es_alumno',
        'error', 'Solo se ponen cuentas de alumno en un paquete.');
    end if;
    insert into public.paquete_alumnos (paquete_id, alumno_id) values (p_paquete, p_alumno)
    on conflict do nothing;
    v_usados := v_usados + 1;
  end if;

  return jsonb_build_object('ok', true, 'paquete', v_p.nombre, 'vigente_hasta', v_p.vigente_hasta,
                            'usados', v_usados, 'cupos', v_p.cupos);
end;
$$;

revoke execute on function public.paquete_alta_meter(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.paquete_alta_meter(uuid, uuid, uuid) to service_role;
