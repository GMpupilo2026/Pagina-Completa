-- La prueba gratis pasa de 3 a 5 días, y cualquiera la abre SOLA desde
-- prueba-gratis.html, sin pedirla por WhatsApp y sin que intervenga quien
-- administra (lo pidió el dueño del sitio: «que no necesiten planes, que
-- entren sin trámite»).
--
-- Tres cosas:
--   1. `prueba_gratis_activar()` (la que usa administración) ahora da 5 días
--      en lugar de 3. Es la misma prueba: una sola duración para todas.
--   2. `prueba_autoservicio_frenar()` y `prueba_autoservicio_activar()` son
--      las dos funciones de la Edge Function `prueba-autoservicio` (la llama
--      quien todavía no tiene cuenta, con verify_jwt en false). Son la misma
--      idea que `cuenta_invitado_*` del Centroamericano, pero SIN fechas: el
--      freno es el tipo 'prueba' de frenar_envio_publico() (3 por IP en una
--      hora y 40 en total por hora), y la activación guarda 5 días con
--      origen 'autoservicio'.
--   3. La columna `origen` admite el valor nuevo.
--
-- EL CORTE SIGUE SIENDO LA BASE, igual que con la prueba de administración:
-- `acceso_vigente()` pregunta por `pruebas_gratis.vence` antes que por el
-- interruptor. A los 5 días exactos (now() + 5 días) `vence > now()` deja de
-- ser verdad y se cierran las políticas restrictivas, los triggers y el
-- candado de los cursos. Con un paquete vigente, vuelve a entrar con el mismo
-- usuario y su progreso.
--
-- Ver «La prueba gratis de 5 días» en docs/decisiones/cobros-acceso-y-tienda.md.

-- ---- la marca de origen admite el alta de autoservicio ----
alter table public.pruebas_gratis drop constraint pruebas_gratis_origen_conocido;
alter table public.pruebas_gratis add constraint pruebas_gratis_origen_conocido
  check (origen is null or origen in ('centroamericano-2026', 'autoservicio'));
comment on column public.pruebas_gratis.origen is
  'null: la prueba de 5 días que crea administración por WhatsApp (prueba_gratis_activar). ''autoservicio'': la prueba de 5 días que la persona se abrió sola desde prueba-gratis.html (prueba_autoservicio_activar). ''centroamericano-2026'': cuenta de invitado de 5 días del Centroamericano (cuenta_invitado_activar).';

-- ---- el freno de la prueba de autoservicio (solo la service role) ----
-- Usa el tipo 'prueba' de frenar_envio_publico(): 3 por IP en una hora y 40
-- en total por hora, para el ámbito 'autoservicio'. Es el tope de una prueba
-- por persona: un script no abre cuentas en serie.
create or replace function public.prueba_autoservicio_frenar(p_ip text)
 returns text
 language sql
 security definer
 set search_path to 'public'
as $function$
  select interno.frenar_envio_publico('prueba', 'autoservicio', null, nullif(left(btrim(coalesce(p_ip, '')), 64), ''));
$function$;
revoke execute on function public.prueba_autoservicio_frenar(text) from public, anon, authenticated;
grant execute on function public.prueba_autoservicio_frenar(text) to service_role;

-- ---- la activación de la cuenta de autoservicio (solo la service role) ----
-- Igual que prueba_gratis_activar(): solo una cuenta de alumno creada hace
-- menos de 10 minutos y con la aceptación legal. El vencimiento se guarda aquí
-- (now() + 5 días) y se devuelve LEÍDO de la fila guardada.
create or replace function public.prueba_autoservicio_activar(
  p_alumno uuid, p_nombre text, p_ip text, p_privacidad text, p_terminos text)
 returns timestamptz
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare v_vence timestamptz;
begin
  if not coalesce(interno.version_legal_valida(p_privacidad) and interno.version_legal_valida(p_terminos), false) then
    raise exception 'Falta aceptar la Política de privacidad y los Términos.' using errcode = '22023';
  end if;
  if not exists (select 1 from public.profiles p
                  where p.id = p_alumno and p.role = 'alumno' and not coalesce(p.is_admin, false)
                    and p.created_at > now() - interval '10 minutes') then
    raise exception 'Esa no es una cuenta de prueba recién creada.' using errcode = '42501';
  end if;

  update public.profiles set full_name = left(btrim(p_nombre), 80) where id = p_alumno;
  insert into public.pruebas_gratis (alumno_id, vence, ip, privacidad_version, terminos_version, origen)
  values (p_alumno, now() + interval '5 days', nullif(left(btrim(coalesce(p_ip, '')), 64), ''),
          p_privacidad, p_terminos, 'autoservicio');

  select g.vence into v_vence from public.pruebas_gratis g where g.alumno_id = p_alumno;
  return v_vence;
end;
$function$;
revoke execute on function public.prueba_autoservicio_activar(uuid, text, text, text, text) from public, anon, authenticated;
grant execute on function public.prueba_autoservicio_activar(uuid, text, text, text, text) to service_role;

-- ---- la prueba de administración también da 5 días ----
-- Misma función de antes (migración 20260925022001), con 5 días en lugar de 3.
create or replace function public.prueba_gratis_activar(
  p_alumno uuid, p_nombre text, p_ip text, p_privacidad text, p_terminos text)
 returns timestamptz
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare v_vence timestamptz;
begin
  if not coalesce(interno.version_legal_valida(p_privacidad) and interno.version_legal_valida(p_terminos), false) then
    raise exception 'Falta aceptar la Política de privacidad y los Términos.' using errcode = '22023';
  end if;
  if not exists (select 1 from public.profiles p
                  where p.id = p_alumno and p.role = 'alumno' and not coalesce(p.is_admin, false)
                    and p.created_at > now() - interval '10 minutes') then
    raise exception 'Esa no es una cuenta de prueba recién creada.' using errcode = '42501';
  end if;

  update public.profiles set full_name = left(btrim(p_nombre), 80) where id = p_alumno;
  insert into public.pruebas_gratis (alumno_id, vence, ip, privacidad_version, terminos_version)
  values (p_alumno, now() + interval '5 days', nullif(left(btrim(coalesce(p_ip, '')), 64), ''), p_privacidad, p_terminos);

  select g.vence into v_vence from public.pruebas_gratis g where g.alumno_id = p_alumno;
  return v_vence;
end;
$function$;
revoke execute on function public.prueba_gratis_activar(uuid, text, text, text, text) from public, anon, authenticated;
grant execute on function public.prueba_gratis_activar(uuid, text, text, text, text) to service_role;
