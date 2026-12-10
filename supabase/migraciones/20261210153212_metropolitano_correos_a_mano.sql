create table if not exists interno.metropolitano_correo_ajuste (
  id boolean primary key default true check (id),
  automatico boolean not null default false,
  nota text,
  cambiado_en timestamptz not null default now()
);
insert into interno.metropolitano_correo_ajuste (id, automatico, nota)
values (true, false, 'Apagado a pedido del dueño el 10/12/2026: los correos se mandan a mano desde la lista de inscritos.')
on conflict (id) do nothing;
revoke all on interno.metropolitano_correo_ajuste from public, anon, authenticated;

create or replace function interno.metropolitano_correo_tocar()
 returns void
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  v_aviso text;
begin
  -- El interruptor (desde el 10/12/2026): apagado, nada sale solo.
  if not coalesce((select a.automatico from interno.metropolitano_correo_ajuste a where a.id), false) then
    return;
  end if;
  if not exists (select 1 from public.metropolitano_inscripciones
                  where confirmacion_en is null and estado = 'activa' and confirmacion_intentos < 3)
     and not interno.metropolitano_avisos_hay() then
    return;
  end if;
  select decrypted_secret into v_aviso from vault.decrypted_secrets where name = 'metropolitano_correo_aviso';
  perform net.http_post(
    url := 'https://bgtijpimpcokxatxxbki.supabase.co/functions/v1/metropolitano-correo',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-aviso', v_aviso),
    body := jsonb_build_object('accion', 'enviar'),
    timeout_milliseconds := 120000);
end;
$function$;
