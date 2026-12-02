-- Metropolitano 2026: aceptar una inscripción con algo pendiente.
--
-- Pedido del dueño (28/11/2026): «a la hora de anular o aceptar un jugador,
-- que se pueda aceptar para que pueda verse en lista, pero que a su vez tenga
-- algún pendiente, por ejemplo una foto o el pago: que se acepte, pero con la
-- indicación de que está pendiente de algo».
--
-- 1. Dos columnas: `aceptada` (administración la aceptó: sale en la lista
--    aunque el pago no esté verificado) y `pendientes` (lo que administración
--    marca que falta: foto, documento, datos u otro). El pago pendiente NO se
--    guarda: se deriva de pago_estado (lo que se deriva no se guarda).
-- 2. metropolitano_aceptar(): solo administración; deja `pendientes` exactamente
--    como llega y devuelve la fila vuelta a leer.
-- 3. metropolitano_quien_viene(): salen los jugadores con el pago verificado o
--    aceptados, y cada uno con sus pendientes (los marcados más «pago» si el
--    pago no está verificado).
--
-- Ver «Aceptar con pendientes» en docs/decisiones/cuentas-y-formularios.md.

alter table public.metropolitano_inscripciones
  add column aceptada boolean not null default false,
  add column pendientes text[] not null default '{}'
    constraint metropolitano_pendientes_validos check (pendientes <@ array['foto', 'documento', 'datos', 'otro']);

create or replace function public.metropolitano_aceptar(p_id uuid, p_aceptada boolean, p_pendientes text[])
 returns public.metropolitano_inscripciones
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v public.metropolitano_inscripciones;
begin
  if not coalesce(public.soy_admin(), false) then
    raise exception 'Solo quien administra acepta las inscripciones del Metropolitano.' using errcode = '42501';
  end if;
  if p_aceptada is null or not (coalesce(p_pendientes, '{}') <@ array['foto', 'documento', 'datos', 'otro']) then
    raise exception 'Pendiente inválido.';
  end if;
  update public.metropolitano_inscripciones
     set aceptada = p_aceptada,
         pendientes = array(select distinct e from unnest(coalesce(p_pendientes, '{}')) e order by e),
         revisado_por = auth.uid(), revisado_en = now()
   where id = p_id;
  if not found then
    raise exception 'No existe esa inscripción.';
  end if;
  -- Se vuelve a leer: lo que quedó es lo que se devuelve.
  select * into v from public.metropolitano_inscripciones where id = p_id;
  return v;
end;
$function$;

revoke execute on function public.metropolitano_aceptar(uuid, boolean, text[]) from public, anon;
grant execute on function public.metropolitano_aceptar(uuid, boolean, text[]) to authenticated;

create or replace function public.metropolitano_quien_viene()
 returns jsonb
 language sql
 stable security definer
 set search_path to 'public'
as $function$
  with j as (
    select m.*, t,
           -- Lo que le falta: lo que marcó administración y, si el pago no está verificado, el pago.
           m.pendientes || case when m.pago_estado in ('verificado', 'no_aplica') then '{}'::text[] else array['pago'] end falta
      from public.metropolitano_inscripciones m, unnest(m.torneos) t
     where m.estado = 'activa' and (m.pago_estado = 'verificado' or m.aceptada) and m.rol = 'jugador')
  select coalesce(jsonb_object_agg(x.t, jsonb_build_object('total', x.total, 'lista', x.lista)), '{}'::jsonb)
    from (select j.t, count(*) total,
                 coalesce(jsonb_agg(jsonb_build_object('nombre', j.nombre || ' ' || j.apellidos, 'titulo', j.titulo,
                     'fed', coalesce(j.federacion, case when j.origen = 'cr' then 'CRC' end),
                     'elo', case when j.t = 'BLITZ' then j.elo_blitz else j.elo_estandar end,
                     'delegacion', coalesce(j.delegacion, j.club),
                     'pendientes', to_jsonb(j.falta))
                   order by (case when j.t = 'BLITZ' then j.elo_blitz else j.elo_estandar end) desc nulls last, j.apellidos)
                   filter (where j.acepta_publicidad), '[]'::jsonb) lista
            from j group by j.t) x;
$function$;
