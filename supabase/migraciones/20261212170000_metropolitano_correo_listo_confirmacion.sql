-- Metropolitano 2026: el correo de confirmación sale solo al inscribirse (para que la persona
-- pueda corregir algo) y el resto sigue a mano. Y el correo nuevo «todo listo», que quien
-- administra manda cuando decide que ya no falta nada (la marca es listo_en).
-- Pedido del dueño, 12/12/2026.

-- 1) Un interruptor más: solo la confirmación automática. `automatico` sigue apagado y
--    controla todo lo demás (pagos, pendientes, licencia, enlace, recordatorios, encuesta).
alter table interno.metropolitano_correo_ajuste
  add column if not exists confirmacion_automatica boolean not null default false;

update interno.metropolitano_correo_ajuste
   set confirmacion_automatica = true,
       nota = 'Apagado a pedido del dueño el 10/12/2026: los correos se mandan a mano desde la lista de inscritos. Desde el 12/12/2026 la confirmación al inscribirse sale sola (confirmacion_automatica); el resto sigue a mano.',
       cambiado_en = now()
 where id;

-- 2) La marca del correo «todo listo» (cuándo se mandó; null = no se mandó).
alter table public.metropolitano_inscripciones
  add column if not exists listo_en timestamptz;

-- 3) La base llama a la función: con `automatico` encendido, como antes (todo); con solo
--    `confirmacion_automatica`, pide solo las confirmaciones pendientes. Apagados los dos, nada.
create or replace function interno.metropolitano_correo_tocar()
 returns void
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  v_aviso text;
  v_todo boolean;
  v_solo_confirmacion boolean;
  v_cuerpo jsonb;
begin
  select coalesce(a.automatico, false), coalesce(a.confirmacion_automatica, false)
    into v_todo, v_solo_confirmacion
    from interno.metropolitano_correo_ajuste a where a.id;
  if not coalesce(v_todo, false) and not coalesce(v_solo_confirmacion, false) then
    return;
  end if;
  if not exists (select 1 from public.metropolitano_inscripciones
                  where confirmacion_en is null and estado = 'activa' and confirmacion_intentos < 3)
     and (not coalesce(v_todo, false) or not interno.metropolitano_avisos_hay()) then
    return;
  end if;
  if coalesce(v_todo, false) then
    v_cuerpo := jsonb_build_object('accion', 'enviar');
  else
    v_cuerpo := jsonb_build_object('accion', 'enviar', 'solo', 'confirmacion');
  end if;
  select decrypted_secret into v_aviso from vault.decrypted_secrets where name = 'metropolitano_correo_aviso';
  perform net.http_post(
    url := 'https://bgtijpimpcokxatxxbki.supabase.co/functions/v1/metropolitano-correo',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-aviso', v_aviso),
    body := v_cuerpo,
    timeout_milliseconds := 120000);
end;
$function$;
