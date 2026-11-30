-- Metropolitano 2026: tesorería cambia el estado del pago.
--
-- Pedido del dueño (29/11/2026): «que tesorería pueda cambiar el estado del
-- pago». Corrige la decisión del 28/11 (tesorería solo daba su visto bueno):
-- ahora tesorería también lo deja verificado, rechazado o por revisar, igual
-- que administración, con el mismo correo a la persona.
--
-- metropolitano_tesoreria_pago(p_id, p_pago_estado, p_motivo):
-- - Solo tesorería (administración incluida).
-- - Por revisar, verificado o rechazado. «Sin costo» (no_aplica) lo sigue
--   poniendo solo administración, desde metropolitano-inscritos.html: no es un
--   pago que se revise, es decidir que no se cobra.
-- - Para todo el envío (un comprobante paga a toda la delegación): la fila y,
--   si es de una delegación, las activas de su grupo que no son «sin costo»,
--   como hace metropolitano_revisar().
-- - Rechazar exige el motivo: va en nota_organizacion, que es lo que le llega
--   a la persona en el correo del rechazo. En los otros estados la nota de
--   administración no se toca.
-- - No anula ni reactiva inscripciones (eso sigue en administración).
-- - El correo sale igual que desde administración: el trigger
--   metropolitano_pago_avisa lo dispara al cambiar pago_estado, y el aviso se
--   vuelve a intentar desde cero con el estado nuevo. La auditoría ya anota
--   pago_estado.
-- - Vuelve a leer y devuelve las filas del envío.
--
-- Ver «La página de tesorería» en docs/decisiones/cuentas-y-formularios.md.

create or replace function public.metropolitano_tesoreria_pago(p_id uuid, p_pago_estado text, p_motivo text)
 returns jsonb
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  v public.metropolitano_inscripciones;
  v_motivo text := nullif(btrim(coalesce(p_motivo, '')), '');
begin
  if not coalesce((select interno.metropolitano_soy_tesoreria()), false) then
    raise exception 'Solo tesorería cambia el estado de los pagos del Metropolitano.' using errcode = '42501';
  end if;
  if coalesce(p_pago_estado, '') not in ('por_revisar', 'verificado', 'rechazado') then
    raise exception 'Estado inválido: por revisar, verificado o rechazado.';
  end if;
  if p_pago_estado = 'rechazado' and v_motivo is null then
    raise exception 'Para rechazar un pago hay que escribir el motivo: le llega a la persona.';
  end if;
  if char_length(coalesce(v_motivo, '')) > 500 then
    raise exception 'El motivo puede tener hasta 500 caracteres.';
  end if;
  select * into v from public.metropolitano_inscripciones m where m.id = p_id;
  if not found then
    raise exception 'No existe esa inscripción.';
  end if;
  if v.pago_estado = 'no_aplica' then
    raise exception 'Esta inscripción es sin costo: eso lo cambia administración.';
  end if;
  if v.pago_estado is distinct from p_pago_estado then
    update public.metropolitano_inscripciones m
       set pago_estado = p_pago_estado,
           nota_organizacion = case when p_pago_estado = 'rechazado' then v_motivo else m.nota_organizacion end,
           revisado_por = (select auth.uid()), revisado_en = now()
     where m.id = p_id
        or (v.grupo is not null and m.grupo = v.grupo and m.estado = 'activa' and m.pago_estado <> 'no_aplica');
    -- El correo del pago se vuelve a intentar desde cero con el estado nuevo.
    update public.metropolitano_inscripciones m set pago_aviso_intentos = 0, pago_aviso_error = null
     where m.id = interno.metropolitano_principal(p_id);
  elsif p_pago_estado = 'rechazado' then
    -- Ya estaba rechazado: solo se corrige el motivo.
    update public.metropolitano_inscripciones m set nota_organizacion = v_motivo
     where m.id = p_id
        or (v.grupo is not null and m.grupo = v.grupo and m.estado = 'activa' and m.pago_estado = 'rechazado');
  end if;
  return (select jsonb_agg(jsonb_build_object('id', m.id, 'pago_estado', m.pago_estado, 'nota_organizacion', m.nota_organizacion,
            'revisado_en', m.revisado_en))
            from public.metropolitano_inscripciones m where m.id = p_id or (v.grupo is not null and m.grupo = v.grupo));
end;
$function$;
revoke execute on function public.metropolitano_tesoreria_pago(uuid, text, text) from public, anon;
grant execute on function public.metropolitano_tesoreria_pago(uuid, text, text) to authenticated;
