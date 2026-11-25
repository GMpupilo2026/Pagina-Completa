-- La organización del Metropolitano 2026: a quién de AFUERA del equipo le
-- corresponde cada tarea (Tesorería, Elo, Administrador FCA u Otros).
--
-- Pedido del dueño (24/11/2026): «agrega para registro de nosotros otros
-- encargados; ellos no entrarán a modificar nada, pero nos recordará a
-- nosotros a quién le corresponde algo, al igual que las fechas».
--
-- - Es solo un registro: esas áreas no tienen cuenta ni entran a la página.
-- - Va aparte del responsable del equipo (responsable_id): una tarea puede
--   corresponderle a Tesorería y que Karina le dé seguimiento.
-- - «Otros» lleva su nombre escrito (externo_detalle: «ICODER», «Cruz Roja»).
-- - Lo pone quien coordina, con metropolitano_tarea_externo(), y queda en el
--   historial (acción 'externo').
--
-- Ver «La organización del Metropolitano 2026» en
-- docs/decisiones/cuentas-y-formularios.md.

alter table public.metropolitano_tareas
  add column externo text check (externo is null or externo in ('tesoreria', 'elo', 'admin_fca', 'otros')),
  add column externo_detalle text check (externo_detalle is null or char_length(externo_detalle) between 1 and 80);

alter table public.metropolitano_tareas
  add constraint metropolitano_tareas_otros_con_nombre
  check (externo is distinct from 'otros' or externo_detalle is not null);

alter table public.metropolitano_tareas_historial drop constraint metropolitano_tareas_historial_accion_check;
alter table public.metropolitano_tareas_historial add constraint metropolitano_tareas_historial_accion_check
  check (accion in ('creo', 'marco', 'desmarco', 'asigno', 'solto', 'tomo', 'nota', 'edito', 'archivo', 'reactivo', 'externo'));

-- Quien coordina dice a quién de afuera le corresponde (o lo quita con null).
-- Vuelve a leer la fila.
create or replace function public.metropolitano_tarea_externo(p_id text, p_externo text, p_detalle text default null)
 returns public.metropolitano_tareas
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  v public.metropolitano_tareas;
  yo uuid := (select auth.uid());
  e text := nullif(trim(coalesce(p_externo, '')), '');
  d text := nullif(trim(coalesce(p_detalle, '')), '');
begin
  if not coalesce((select interno.metropolitano_coordina()), false) then
    raise exception 'Solo quien coordina dice a quién le corresponde una tarea.' using errcode = '42501';
  end if;
  if e is not null and e not in ('tesoreria', 'elo', 'admin_fca', 'otros') then
    raise exception 'Ese encargado no existe.' using errcode = '22023';
  end if;
  if e = 'otros' and d is null then
    raise exception 'Escribe a quién le corresponde (por ejemplo, ICODER).' using errcode = '22023';
  end if;
  if d is not null and char_length(d) > 80 then
    raise exception 'El nombre es de 80 letras como mucho.' using errcode = '22023';
  end if;
  if e is distinct from 'otros' then
    d := null;
  end if;
  select * into v from public.metropolitano_tareas t where t.id = p_id for update;
  if not found or not v.activa then
    raise exception 'Esa tarea no existe.' using errcode = 'P0002';
  end if;
  if v.externo is distinct from e or v.externo_detalle is distinct from d then
    update public.metropolitano_tareas
       set externo = e, externo_detalle = d, cambiada_por = yo, cambiada_en = now()
     where id = p_id;
    insert into public.metropolitano_tareas_historial (tarea_id, persona_id, accion, detalle)
    values (p_id, yo, 'externo',
            case e when 'tesoreria' then 'Tesorería' when 'elo' then 'Elo' when 'admin_fca' then 'Administrador FCA'
                   when 'otros' then d else '(nadie de afuera)' end);
  end if;
  select * into v from public.metropolitano_tareas t where t.id = p_id;
  return v;
end;
$function$;
revoke execute on function public.metropolitano_tarea_externo(text, text, text) from public, anon;
grant execute on function public.metropolitano_tarea_externo(text, text, text) to authenticated;
