-- Metropolitano 2026: tesorería corrige a mano los datos del cobro de un envío.
--
-- Pedido del dueño (29/11/2026): «que pueda cambiar manual datos de cobros».
-- El caso: un envío con un código de descuento del 100 % («Sin costo», $0.00)
-- que igual mandó un SINPE; o un depósito con la fecha, la hora, la
-- referencia o el método mal escritos. Hasta ahora eso solo se arreglaba con
-- SQL.
--
-- 1. Columna cobro_a_mano (jsonb {por, en, motivo}): la última corrección a
--    mano, para que la tarjeta diga quién la hizo, cuándo y por qué. El
--    historial completo queda en la bitácora de auditoría (punto 3).
-- 2. metropolitano_tesoreria_cobro(p_id, p_metodo, p_referencia, p_fecha,
--    p_hora, p_montos, p_motivo): tesorería o administración. El método, la
--    referencia, la fecha y la hora del depósito se ponen en todo el envío;
--    el monto (dólares y colones) va por persona (p_montos =
--    [{id, usd, crc}], solo personas activas del envío). El motivo es
--    obligatorio. Si una persona «sin costo» pasa a deber algo, su pago
--    queda «por revisar» (ese estado no manda correo).
-- 3. La auditoría anota también el monto en colones, el método, la
--    referencia, la fecha, la hora y cobro_a_mano.
-- 4. metropolitano_tesoreria_pagos() devuelve cobro_a_mano con el nombre de
--    quien corrigió.
--
-- Ver «La página de tesorería» en docs/decisiones/cuentas-y-formularios.md.

-- ---------------------------------------------------------------- 1. columna
alter table public.metropolitano_inscripciones add column cobro_a_mano jsonb;

-- ---------------------------------------------------------------- 2. corregir
create function public.metropolitano_tesoreria_cobro(p_id uuid, p_metodo text, p_referencia text, p_fecha date, p_hora time,
                                                     p_montos jsonb, p_motivo text)
 returns jsonb
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  v_grupo uuid;
  v_motivo text := nullif(btrim(coalesce(p_motivo, '')), '');
  v_ref text := nullif(btrim(coalesce(p_referencia, '')), '');
  v_hoy date := (now() at time zone 'America/Costa_Rica')::date;
begin
  if not coalesce((select interno.metropolitano_soy_tesoreria()), false) then
    raise exception 'Solo tesorería corrige los cobros del Metropolitano.' using errcode = '42501';
  end if;
  if v_motivo is null or char_length(v_motivo) > 500 then
    raise exception 'Escribe por qué corriges el cobro (hasta 500 caracteres): queda anotado.';
  end if;
  if p_metodo is not null and p_metodo not in ('colones', 'dolares', 'paypal', 'sinpe') then
    raise exception 'Método inválido.';
  end if;
  if char_length(coalesce(v_ref, '')) > 60 then
    raise exception 'La referencia puede tener hasta 60 caracteres.';
  end if;
  if p_fecha is not null and (p_fecha < date '2026-01-01' or p_fecha > v_hoy) then
    raise exception 'La fecha del depósito tiene que ser de este año y no puede ser futura.';
  end if;
  if p_hora is not null and p_fecha is null then
    raise exception 'Para poner la hora del depósito hace falta la fecha.';
  end if;
  if jsonb_typeof(coalesce(p_montos, '[]'::jsonb)) <> 'array' then
    raise exception 'Los montos tienen que venir en una lista.';
  end if;
  select m.grupo into v_grupo from public.metropolitano_inscripciones m where m.id = p_id;
  if not found then
    raise exception 'No existe esa inscripción.';
  end if;
  if exists (select 1 from jsonb_to_recordset(coalesce(p_montos, '[]'::jsonb)) as x(id uuid, usd numeric, crc numeric)
              where x.usd is null or x.crc is null or x.usd < 0 or x.usd > 5000 or x.usd <> round(x.usd, 2)
                 or x.crc < 0 or x.crc > 3000000 or x.crc <> trunc(x.crc)
                 or not exists (select 1 from public.metropolitano_inscripciones m
                                 where m.id = x.id and m.estado = 'activa'
                                   and (m.id = p_id or (v_grupo is not null and m.grupo = v_grupo)))) then
    raise exception 'Cada monto va en una persona activa de este envío: dólares entre 0 y 5000 con dos decimales, colones enteros.';
  end if;

  -- El depósito y la nota de la corrección, en todo el envío.
  update public.metropolitano_inscripciones m
     set pago_metodo = p_metodo, pago_referencia = v_ref, pago_fecha = p_fecha, pago_hora = p_hora,
         cobro_a_mano = jsonb_build_object('por', (select auth.uid()), 'en', now(), 'motivo', v_motivo)
   where m.id = p_id or (v_grupo is not null and m.grupo = v_grupo);
  -- El monto, persona por persona.
  update public.metropolitano_inscripciones m
     set monto_usd = x.usd, monto_crc = x.crc::int,
         pago_estado = case when m.pago_estado = 'no_aplica' and x.usd > 0 then 'por_revisar' else m.pago_estado end
    from jsonb_to_recordset(coalesce(p_montos, '[]'::jsonb)) as x(id uuid, usd numeric, crc numeric)
   where m.id = x.id;

  return (select jsonb_agg(jsonb_build_object('id', m.id, 'pago_metodo', m.pago_metodo, 'pago_referencia', m.pago_referencia,
            'pago_fecha', m.pago_fecha, 'pago_hora', m.pago_hora, 'monto_usd', m.monto_usd, 'monto_crc', m.monto_crc,
            'pago_estado', m.pago_estado,
            'cobro_a_mano', m.cobro_a_mano || jsonb_build_object('por_nombre',
              (select coalesce(nullif(trim(pr.full_name), ''), 'Sin nombre') from public.profiles pr where pr.id = (select auth.uid())))))
            from public.metropolitano_inscripciones m where m.id = p_id or (v_grupo is not null and m.grupo = v_grupo));
end;
$function$;
revoke execute on function public.metropolitano_tesoreria_cobro(uuid, text, text, date, time, jsonb, text) from public, anon;
grant execute on function public.metropolitano_tesoreria_cobro(uuid, text, text, date, time, jsonb, text) to authenticated;

-- ---------------------------------------------------------------- 3. auditoría
drop trigger auditar on public.metropolitano_inscripciones;
create trigger auditar after insert or delete or update on public.metropolitano_inscripciones
  for each row execute function interno.auditar('pago_estado', 'estado', 'monto_usd', 'torneos', 'rol', 'grupo', 'comprobante', 'comprobantes_extra',
                                                'monto_crc', 'pago_metodo', 'pago_referencia', 'pago_fecha', 'pago_hora', 'cobro_a_mano');

-- ---------------------------------------------------------------- 4. lo que ve tesorería
do $migracion$
declare
  f constant text := 'public.metropolitano_tesoreria_pagos()';
  a constant text := $a$'comprobantes_extra', interno.metropolitano_comprobantes_extra(m.comprobantes_extra),$a$;
  b constant text := $a$'comprobantes_extra', interno.metropolitano_comprobantes_extra(m.comprobantes_extra),
        'cobro_a_mano', m.cobro_a_mano || jsonb_build_object('por_nombre',
          (select coalesce(nullif(trim(pr.full_name), ''), 'Sin nombre') from public.profiles pr where pr.id::text = m.cobro_a_mano->>'por')),$a$;
  d text := pg_get_functiondef(f::regprocedure);
begin
  if position(a in d) = 0 then
    raise exception 'No encontré en % el texto «%»', f, a;
  end if;
  execute replace(d, a, b);
end
$migracion$;
