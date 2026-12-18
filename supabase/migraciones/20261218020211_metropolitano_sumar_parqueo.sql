-- Metropolitano 2026: tesorería suma días de parqueo a una inscripción.
--
-- Pedido del dueño (17/12/2026): «agrega el botón para sumar días de
-- parqueo». El caso: Junior Sandoval tenía parqueo del 27 al 30, pagó por
-- SINPE el 26 y tesorería subió el comprobante, pero ninguna pantalla dejaba
-- cambiar parqueo_dias después de inscribirse (se arregló con la migración
-- 20261217193253). Ahora lo hace tesorería (o administración) desde la tarjeta
-- del envío.
--
-- 1. metropolitano_tesoreria_parqueo(p_id, p_dias, p_motivo): suma a la
--    persona p_id (activa y con parqueo) los días p_dias, que tienen que ser
--    días del parqueo (interno.metropolitano_parqueo_dias()) que todavía no
--    tenía. Solo suma: no quita días. El cupo de cada día se revisa con la
--    fila del parqueo bloqueada, como al inscribirse. El cobro sale de las
--    mismas reglas que metropolitano_inscribir():
--      - al invitado (GM, IM, WGM) y al árbitro el parqueo no se le cobra: se
--        reconoce porque su parqueo_usd es 0; los días nuevos tampoco;
--      - si no, cada día a precio_crc_dia, exacto en colones; en dólares al
--        tipo de cambio de la inscripción de esa persona (tipo_cambio, o el de
--        hoy si no lo tiene);
--      - el código de descuento baja el parqueo en su porcentaje (el de
--        descuento_porcentajes, o descuento_pct si el código aplica al
--        parqueo), igual que al inscribirse.
--    parqueo_usd sube el precio de lista de los días nuevos (como se guarda
--    al inscribirse, antes del descuento); monto_usd y monto_crc suben lo que
--    se cobra. El IVA de la factura electrónica no se suma: si la persona lleva
--    factura con IVA, tesorería lo corrige con «Corregir los datos del cobro».
--    El estado del pago no cambia (no sale correo), salvo que la persona fuera
--    «sin costo» y ahora deba algo: queda «por revisar», como en
--    metropolitano_tesoreria_cobro(). El motivo es obligatorio y queda en
--    cobro_a_mano con quién y cuándo.
-- 2. La auditoría anota también parqueo_dias y parqueo_usd.
--
-- Ver «La página de tesorería» en docs/decisiones/cuentas-y-formularios.md.

-- ---------------------------------------------------------------- 1. sumar días
create function public.metropolitano_tesoreria_parqueo(p_id uuid, p_dias date[], p_motivo text)
 returns jsonb
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  v_motivo text := nullif(btrim(coalesce(p_motivo, '')), '');
  v_m public.metropolitano_inscripciones%rowtype;
  v_parq public.metropolitano_parqueo%rowtype;
  v_nuevos date[];
  v_lleno record;
  v_n int;
  v_gratis boolean;
  v_pct int;
  v_tc numeric;
  v_lista numeric;
  v_usd numeric;
  v_crc int;
begin
  if not coalesce((select interno.metropolitano_soy_tesoreria()), false) then
    raise exception 'Solo tesorería suma días de parqueo en el Metropolitano.' using errcode = '42501';
  end if;
  if v_motivo is null or char_length(v_motivo) > 500 then
    raise exception 'Escribe por qué sumas los días (hasta 500 caracteres): queda anotado.';
  end if;
  select coalesce(array_agg(distinct d order by d), '{}') into v_nuevos from unnest(coalesce(p_dias, '{}')) d where d is not null;
  if cardinality(v_nuevos) = 0 then
    raise exception 'Marca qué días de parqueo sumas.';
  end if;
  if not (v_nuevos <@ array(select interno.metropolitano_parqueo_dias())) then
    raise exception 'Los días de parqueo son del 26 al 30 de diciembre.';
  end if;

  -- La fila del parqueo bloqueada: dos sumas a la vez no se pasan del cupo.
  select * into v_parq from public.metropolitano_parqueo where id for update;
  if not found or coalesce(v_parq.precio_crc_dia, 0) <= 0 then
    raise exception 'El parqueo no tiene precio: lo configura administración.';
  end if;
  select * into v_m from public.metropolitano_inscripciones m where m.id = p_id for update;
  if not found then
    raise exception 'No existe esa inscripción.';
  end if;
  if v_m.estado <> 'activa' then
    raise exception 'La inscripción está anulada.';
  end if;
  if not coalesce(v_m.parqueo, false) then
    raise exception 'Esta persona no pidió parqueo: para comprarlo, usa «Solo el parqueo» en la inscripción.';
  end if;
  if v_nuevos && coalesce(v_m.parqueo_dias, '{}') then
    raise exception 'Alguno de esos días ya lo tenía.';
  end if;
  select u.dia, u.usados into v_lleno
    from interno.metropolitano_parqueo_por_dia() u
   where u.dia = any (v_nuevos) and u.usados >= v_parq.cupos
   order by u.dia limit 1;
  if found then
    raise exception 'El parqueo del % ya está lleno.', interno.metropolitano_dia(v_lleno.dia);
  end if;

  -- El cobro, con las reglas de metropolitano_inscribir().
  v_n := cardinality(v_nuevos);
  v_gratis := cardinality(coalesce(v_m.parqueo_dias, '{}')) > 0 and coalesce(v_m.parqueo_usd, 0) = 0;
  v_pct := case when v_m.descuento_porcentajes is not null and v_m.descuento_porcentajes <> '{}'::jsonb
                  then least(greatest(coalesce((v_m.descuento_porcentajes->>'parqueo')::int, 0), 0), 100)
                when 'parqueo' = any (coalesce(v_m.descuento_aplica, '{}')) then least(greatest(coalesce(v_m.descuento_pct, 0), 0), 100)
                else 0 end;
  v_tc := coalesce(nullif(v_m.tipo_cambio, 0), interno.metropolitano_tc());
  v_lista := case when v_gratis then 0 else round(v_n * v_parq.precio_crc_dia / v_tc, 2) end;
  v_usd := v_lista - round(v_lista * v_pct / 100.0, 2);
  v_crc := case when v_gratis then 0 else round(v_n * v_parq.precio_crc_dia * (100 - v_pct) / 100.0)::int end;

  update public.metropolitano_inscripciones m
     set parqueo_dias = array(select distinct d from unnest(coalesce(m.parqueo_dias, '{}') || v_nuevos) d order by d),
         parqueo_usd = coalesce(m.parqueo_usd, 0) + v_lista,
         monto_usd = coalesce(m.monto_usd, 0) + v_usd,
         monto_crc = coalesce(m.monto_crc, 0) + v_crc,
         pago_estado = case when m.pago_estado = 'no_aplica' and v_usd > 0 then 'por_revisar' else m.pago_estado end,
         cobro_a_mano = jsonb_build_object('por', (select auth.uid()), 'en', now(),
           'motivo', 'Parqueo: se ' || case when v_n = 1 then 'sumó el ' else 'sumaron el ' end
                     || (select string_agg(to_char(d, 'DD/MM'), ', ' order by d) from unnest(v_nuevos) d) || '. ' || v_motivo)
   where m.id = p_id;

  return (select jsonb_build_object('id', m.id, 'parqueo_dias', m.parqueo_dias, 'parqueo_usd', m.parqueo_usd,
            'monto_usd', m.monto_usd, 'monto_crc', m.monto_crc, 'pago_estado', m.pago_estado,
            'sumado_usd', v_usd, 'sumado_crc', v_crc,
            'cobro_a_mano', m.cobro_a_mano || jsonb_build_object('por_nombre',
              (select coalesce(nullif(trim(pr.full_name), ''), 'Sin nombre') from public.profiles pr where pr.id = (select auth.uid()))))
            from public.metropolitano_inscripciones m where m.id = p_id);
end;
$function$;
revoke execute on function public.metropolitano_tesoreria_parqueo(uuid, date[], text) from public, anon;
grant execute on function public.metropolitano_tesoreria_parqueo(uuid, date[], text) to authenticated;

-- ---------------------------------------------------------------- 2. auditoría
drop trigger auditar on public.metropolitano_inscripciones;
create trigger auditar after insert or delete or update on public.metropolitano_inscripciones
  for each row execute function interno.auditar('pago_estado', 'estado', 'monto_usd', 'torneos', 'rol', 'grupo', 'comprobante', 'comprobantes_extra',
                                                'monto_crc', 'pago_metodo', 'pago_referencia', 'pago_fecha', 'pago_hora', 'cobro_a_mano',
                                                'parqueo_dias', 'parqueo_usd');
