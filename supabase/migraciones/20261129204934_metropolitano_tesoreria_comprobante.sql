-- Metropolitano 2026: tesorería adjunta el comprobante a mano.
--
-- Pedido del dueño (29/11/2026): «poder adjuntar comprobante a mano», en la
-- tarjeta de tesorería de un envío que llegó sin comprobante (MET-0054, por
-- ejemplo: el pago llegó por otro lado, o se mandó por WhatsApp).
--
-- 1. Columnas comprobante_a_mano_por / _en: quién lo adjuntó y cuándo (la
--    tarjeta lo dice, para que nadie lo confunda con el que mandó la persona).
-- 2. metropolitano_tesoreria_comprobante(p_id, p_ruta): pone el archivo ya
--    subido en todas las filas del envío (un comprobante paga a toda la
--    delegación). Solo tesorería (administración incluida); el archivo tiene
--    que existir en el bucket, haberlo subido quien llama y no ser de otra
--    inscripción. Si el envío ya tiene comprobante, solo administración lo
--    cambia: tesorería no reemplaza la prueba de un pago. No toca el estado del
--    pago ni manda correos (eso sigue en administración). Vuelve a leer.
-- 3. La auditoría anota también el cambio de comprobante.
-- 4. metropolitano_tesoreria_pagos() devuelve quién lo adjuntó a mano.
--
-- Subir al bucket ya lo permite metropolitano_subir (carpeta comprobante/,
-- mientras se reciben inscripciones), y leerlo después, metropolitano_tesoreria_leer.
-- Ver «La página de tesorería» en docs/decisiones/cuentas-y-formularios.md.

-- ---------------------------------------------------------------- 1. columnas
alter table public.metropolitano_inscripciones
  add column comprobante_a_mano_por uuid references public.profiles(id) on delete set null,
  add column comprobante_a_mano_en timestamptz;

-- ---------------------------------------------------------------- 2. adjuntar
create or replace function public.metropolitano_tesoreria_comprobante(p_id uuid, p_ruta text)
 returns jsonb
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  v_grupo uuid;
  v_tiene boolean;
begin
  if not coalesce((select interno.metropolitano_soy_tesoreria()), false) then
    raise exception 'Solo tesorería adjunta comprobantes del Metropolitano.' using errcode = '42501';
  end if;
  if coalesce(p_ruta, '') !~ '^comprobante/[a-z0-9-]{8,64}/[A-Za-z0-9._-]{1,70}\.(jpg|png|webp|pdf)$' then
    raise exception 'El comprobante tiene que ser una foto o un PDF.';
  end if;
  if not exists (select 1 from storage.objects o
                  where o.bucket_id = 'metropolitano-2026' and o.name = p_ruta
                    and o.owner_id = (select auth.uid())::text) then
    raise exception 'No encontré el archivo subido. Intenta de nuevo.';
  end if;
  if exists (select 1 from public.metropolitano_inscripciones m where m.comprobante = p_ruta) then
    raise exception 'Ese archivo ya es el comprobante de otra inscripción.';
  end if;
  select m.grupo into v_grupo from public.metropolitano_inscripciones m where m.id = p_id;
  if not found then
    raise exception 'No existe esa inscripción.';
  end if;
  select bool_or(m.comprobante is not null) into v_tiene
    from public.metropolitano_inscripciones m
   where m.id = p_id or (v_grupo is not null and m.grupo = v_grupo);
  if v_tiene and not coalesce((select public.soy_admin()), false) then
    raise exception 'Este envío ya tiene comprobante: solo administración lo cambia.' using errcode = '42501';
  end if;
  update public.metropolitano_inscripciones m
     set comprobante = p_ruta,
         comprobante_a_mano_por = (select auth.uid()),
         comprobante_a_mano_en = now()
   where m.id = p_id or (v_grupo is not null and m.grupo = v_grupo);
  return (select jsonb_agg(jsonb_build_object('id', m.id, 'comprobante', m.comprobante, 'comprobante_a_mano_en', m.comprobante_a_mano_en,
            'comprobante_a_mano_por', (select coalesce(nullif(trim(p.full_name), ''), 'Sin nombre') from public.profiles p where p.id = m.comprobante_a_mano_por)))
            from public.metropolitano_inscripciones m where m.id = p_id or (v_grupo is not null and m.grupo = v_grupo));
end;
$function$;
revoke execute on function public.metropolitano_tesoreria_comprobante(uuid, text) from public, anon;
grant execute on function public.metropolitano_tesoreria_comprobante(uuid, text) to authenticated;

-- ---------------------------------------------------------------- 3. auditoría
drop trigger auditar on public.metropolitano_inscripciones;
create trigger auditar after insert or delete or update on public.metropolitano_inscripciones
  for each row execute function interno.auditar('pago_estado', 'estado', 'monto_usd', 'torneos', 'rol', 'grupo', 'comprobante');

-- ---------------------------------------------------------------- 4. lo que ve tesorería
do $migracion$
declare
  f constant text := 'public.metropolitano_tesoreria_pagos()';
  a constant text := $a$'tesoreria_revisado_en', m.tesoreria_revisado_en, 'tesoreria_nota', m.tesoreria_nota,$a$;
  b constant text := $a$'tesoreria_revisado_en', m.tesoreria_revisado_en, 'tesoreria_nota', m.tesoreria_nota,
        'comprobante_a_mano_en', m.comprobante_a_mano_en,
        'comprobante_a_mano_por', (select coalesce(nullif(trim(p.full_name), ''), 'Sin nombre') from public.profiles p where p.id = m.comprobante_a_mano_por),$a$;
  d text := pg_get_functiondef(f::regprocedure);
begin
  if position(a in d) = 0 then
    raise exception 'No encontré en % el texto «%»', f, a;
  end if;
  execute replace(d, a, b);
end
$migracion$;
