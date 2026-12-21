-- El descanso pedido del Metropolitano 2026 (pedido del dueño, 21/12/2026): un
-- jugador pide NO ser emparejado en una o dos rondas (bye pedido, medio punto).
-- Ver «El descanso pedido» en docs/decisiones/cuentas-y-formularios.md.
--
-- QUE LA PIDA LA PERSONA, Y NO OTRA
-- El riesgo no es que alguien se pida un descanso a sí mismo: es que se lo
-- pida a OTRO para quitarle la partida. Por eso el formulario
-- (metropolitano-descanso.html, sin cuenta) solo INICIA la solicitud:
-- 1. Pide el código MET-…, la fecha de nacimiento y el torneo. Contesta lo
--    mismo coincidan o no (no dice quién está inscrito).
-- 2. Si coinciden, le llega un correo al correo registrado de ese jugador: el
--    suyo propio si es mayor de edad y lo dio; si es menor (o no dio uno), el
--    de quien lo inscribió (su encargado o el delegado).
-- 3. La solicitud cuenta solo cuando alguien la CONFIRMA desde ese correo, con
--    un botón en la página (no al abrir el enlace: los antivirus del correo
--    abren los enlaces solos).
-- El secreto del correo es de un solo envío y vive en una tabla que nadie lee
-- desde afuera; detrás del # de la dirección, no viaja al servidor.
--
-- LAS REGLAS (las comunes de los torneos FIDE, elegidas por el dueño)
-- - Vale medio punto (lo carga el árbitro en Swiss-Manager).
-- - Solo en los torneos clásicos (A, B y U14), de la ronda 1 a la 7: nunca en
--   las dos últimas (8 y 9). Como mucho 2 por jugador.
-- - Hasta que termina la ronda anterior (su hora de inicio más lo que dura
--   cada ritmo, la misma cuenta de js/metropolitano-reglas.js); la ronda 1,
--   hasta las 8:00 p. m. de la víspera. Pasado el corte ya no se pide, ni se
--   confirma, ni se cancela: se habla con el árbitro.
-- - Una solicitud sin confirmar vence a las 24 horas.
-- - En la mesa del árbitro, presencial (con el gafete o la cédula), la anota
--   administración ya confirmada, y queda quién la anotó.
-- Nada se borra: se cancela, con quién y cuándo.

-- 1. Las tablas -------------------------------------------------------------

create table public.metropolitano_descanso_solicitudes (
  id              uuid primary key default gen_random_uuid(),
  inscripcion     uuid not null references public.metropolitano_inscripciones(id),
  torneo          text not null check (torneo in ('A', 'B', 'U14')),
  motivo          text check (char_length(motivo) <= 500),
  origen          text not null default 'formulario' check (origen in ('formulario', 'mesa')),
  token           text unique,
  para            text,
  pedido_en       timestamptz not null default now(),
  anotado_por     uuid references auth.users(id),
  correo_en       timestamptz,
  correo_error    text,
  correo_tomado   timestamptz,
  correo_intentos int not null default 0
);
create index metropolitano_descanso_solicitudes_inscripcion on public.metropolitano_descanso_solicitudes (inscripcion);
alter table public.metropolitano_descanso_solicitudes enable row level security;
revoke all on public.metropolitano_descanso_solicitudes from anon, authenticated;

create table public.metropolitano_descansos (
  id             uuid primary key default gen_random_uuid(),
  solicitud      uuid not null references public.metropolitano_descanso_solicitudes(id),
  inscripcion    uuid not null references public.metropolitano_inscripciones(id),
  torneo         text not null check (torneo in ('A', 'B', 'U14')),
  ronda          int not null check (ronda between 1 and 7),
  confirmado_en  timestamptz,
  cancelado_en   timestamptz,
  cancelado_por  text check (cancelado_por in ('persona', 'organizacion')),
  cancelado_quien uuid references auth.users(id),
  cargado_en     timestamptz,
  cargado_por    uuid references auth.users(id),
  unique (solicitud, ronda)
);
-- La misma ronda no queda pedida (confirmada) dos veces para la misma persona.
create unique index metropolitano_descansos_una_vez on public.metropolitano_descansos (inscripcion, ronda)
  where confirmado_en is not null and cancelado_en is null;
create index metropolitano_descansos_solicitud on public.metropolitano_descansos (solicitud);
alter table public.metropolitano_descansos enable row level security;
revoke all on public.metropolitano_descansos from anon, authenticated;

-- 2. Las reglas ---------------------------------------------------------------

-- Hasta cuándo se pide (y se confirma o cancela) el descanso de una ronda. Las
-- horas son las de HORARIOS y DURACION_HORAS de js/metropolitano-reglas.js
-- (verificar-metropolitano-descanso.js compara las dos copias).
create or replace function interno.metropolitano_descanso_corte(p_torneo text, p_ronda int)
returns timestamptz
language sql
immutable
set search_path = ''
as $$
  select case
    when p_ronda = 1 then case p_torneo when 'U14' then timestamptz '2026-12-26 20:00-06' else timestamptz '2026-12-25 20:00-06' end
    else (select h.inicio + make_interval(hours => h.horas)
            from (values
              ('A', 1, timestamptz '2026-12-26 09:00-06', 5), ('A', 2, timestamptz '2026-12-26 16:00-06', 5),
              ('A', 3, timestamptz '2026-12-27 09:00-06', 5), ('A', 4, timestamptz '2026-12-27 16:00-06', 5),
              ('A', 5, timestamptz '2026-12-28 09:00-06', 5), ('A', 6, timestamptz '2026-12-28 16:00-06', 5),
              ('B', 1, timestamptz '2026-12-26 10:00-06', 4), ('B', 2, timestamptz '2026-12-26 15:00-06', 4),
              ('B', 3, timestamptz '2026-12-27 10:00-06', 4), ('B', 4, timestamptz '2026-12-27 15:00-06', 4),
              ('B', 5, timestamptz '2026-12-28 10:00-06', 4), ('B', 6, timestamptz '2026-12-28 15:00-06', 4),
              ('U14', 1, timestamptz '2026-12-27 09:00-06', 2), ('U14', 2, timestamptz '2026-12-27 13:00-06', 2),
              ('U14', 3, timestamptz '2026-12-27 16:00-06', 2), ('U14', 4, timestamptz '2026-12-28 09:00-06', 2),
              ('U14', 5, timestamptz '2026-12-28 13:00-06', 2), ('U14', 6, timestamptz '2026-12-29 09:00-06', 2)
            ) as h(torneo, ronda, inicio, horas)
           where h.torneo = p_torneo and h.ronda = p_ronda - 1)
  end;
$$;
revoke execute on function interno.metropolitano_descanso_corte(text, int) from public, anon, authenticated;

-- El torneo clásico de una persona (A, B o U14; el Blitz no lleva descanso).
create or replace function interno.metropolitano_clasico_de(p_torneos text[])
returns text
language sql
immutable
set search_path = ''
as $$
  select t from unnest(array['A', 'B', 'U14']) t where t = any(coalesce(p_torneos, '{}')) limit 1;
$$;
revoke execute on function interno.metropolitano_clasico_de(text[]) from public, anon, authenticated;

-- El freno de los envíos públicos, con un tipo propio: en la sala, muchos
-- jugadores comparten la misma conexión del Estadio, y el de «solicitud» (5
-- por IP en una hora) los frenaría. Cinco por código al día frena a quien
-- pruebe fechas de nacimiento de otro.
create or replace function interno.frenar_envio_publico(p_tipo text, p_ambito text, p_correo text, p_ip text DEFAULT NULL::text)
 returns text
 language plpgsql
 set search_path to 'public'
as $function$
declare
  cab jsonb := coalesce(nullif(current_setting('request.headers', true), '')::jsonb, '{}'::jsonb);
  v_ip text := nullif(btrim(coalesce(
                 p_ip,
                 cab->>'cf-connecting-ip',
                 cab->>'x-real-ip',
                 split_part(cab->>'x-forwarded-for', ',', 1))), '');
  v_correo text := nullif(lower(btrim(coalesce(p_correo, ''))), '');
  v_ambito text := left(coalesce(p_ambito, ''), 200);
  -- Topes: por IP en una hora, por correo en el período, total por hora.
  tope_ip int;  tope_correo int;  periodo_correo interval;  tope_total int;
begin
  case p_tipo
    when 'formulario' then tope_ip := 40; tope_correo := null; periodo_correo := null;              tope_total := 300;
    when 'arbitraje'  then tope_ip := 40; tope_correo := 10;   periodo_correo := interval '1 hour'; tope_total := 200;
    when 'solicitud'  then tope_ip := 5;  tope_correo := 3;    periodo_correo := interval '1 day';  tope_total := 30;
    when 'prueba'     then tope_ip := 3;  tope_correo := null; periodo_correo := null;              tope_total := 40;
    when 'encuesta'   then tope_ip := 40; tope_correo := null; periodo_correo := null;              tope_total := 300;
    when 'quiniela'   then tope_ip := 40; tope_correo := 5;    periodo_correo := interval '1 day';  tope_total := 500;
    when 'invitado'   then tope_ip := 30; tope_correo := null; periodo_correo := null;              tope_total := 150;
    -- Espacio de consultas (herramientas-arbitraje.html): cada una llama a la
    -- IA, así que el tope existe para proteger el gasto, no solo para parar un
    -- script. Diez por IP en una hora alcanza de sobra para una familia o un
    -- club haciendo varias preguntas seguidas; cinco por correo al día frena
    -- probar la misma dirección una y otra vez.
    when 'arbitraje_consulta' then tope_ip := 10; tope_correo := 5; periodo_correo := interval '1 day'; tope_total := 80;
    -- Las cuentas de invitado del Centroamericano (cuenta_invitado_frenar).
    when 'cuenta_evento' then tope_ip := 20; tope_correo := null; periodo_correo := null;           tope_total := 150;
    -- El aviso de ausencia desde la página de la familia: una familia avisa
    -- unas pocas al mes. Seis al día por encargado sobra, y frena un enlace
    -- reenviado que alguien se ponga a apretar.
    when 'familia_ausencia' then tope_ip := 12; tope_correo := 6; periodo_correo := interval '1 day'; tope_total := 200;
    -- El descanso pedido del Metropolitano: el «correo» es el código MET-….
    when 'descanso' then tope_ip := 40; tope_correo := 5; periodo_correo := interval '1 day'; tope_total := 200;
    else raise exception 'tipo de envío desconocido: %', p_tipo;
  end case;

  -- Dos envíos a la vez del mismo tipo no se cuentan uno al otro por fuera.
  perform pg_advisory_xact_lock(hashtext('envios_publicos:' || p_tipo));

  if v_ip is not null and (select count(*) from interno.envios_publicos
        where tipo = p_tipo and ip = v_ip and creado > now() - interval '1 hour') >= tope_ip then
    return 'Llegaron demasiados envíos seguidos desde tu conexión. Espera un rato e intenta de nuevo.';
  end if;

  if v_correo is not null and tope_correo is not null and (select count(*) from interno.envios_publicos
        where tipo = p_tipo and correo = v_correo and creado > now() - periodo_correo) >= tope_correo then
    return 'Ya recibimos varios envíos con este correo. Espera un rato antes de mandar otro.';
  end if;

  if (select count(*) from interno.envios_publicos
        where tipo = p_tipo and ambito = v_ambito and creado > now() - interval '1 hour') >= tope_total then
    return 'Este formulario está recibiendo demasiados envíos en este momento. Intenta de nuevo en una hora.';
  end if;

  insert into interno.envios_publicos (tipo, ambito, ip, correo)
  values (p_tipo, v_ambito, v_ip, v_correo);

  -- Lo de hace más de dos días ya no cuenta para ningún tope.
  delete from interno.envios_publicos where creado < now() - interval '2 days';
  return null;
end;
$function$;

-- 3. El correo de confirmación -----------------------------------------------

-- Llama a metropolitano-correo para que mande los correos de confirmación
-- pendientes. NO depende del interruptor de los correos del Metropolitano
-- (interno.metropolitano_correo_ajuste, apagado desde el 10/12): este correo
-- lo pide la persona misma, y sin él la solicitud no se puede confirmar.
create or replace function interno.metropolitano_descanso_tocar()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_aviso text;
begin
  select decrypted_secret into v_aviso from vault.decrypted_secrets where name = 'metropolitano_correo_aviso';
  if v_aviso is null then return; end if;
  perform net.http_post(
    url := 'https://bgtijpimpcokxatxxbki.supabase.co/functions/v1/metropolitano-correo',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-aviso', v_aviso),
    body := jsonb_build_object('accion', 'enviar', 'solo', 'descansos'),
    timeout_milliseconds := 60000);
end;
$$;
revoke execute on function interno.metropolitano_descanso_tocar() from public, anon, authenticated;

-- Lo que la Edge Function tiene que mandar, ya tomado (en un solo update: dos
-- llamadas a la vez no mandan el mismo correo). Solo la clave de servicio.
create or replace function public.metropolitano_descansos_tomar()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v jsonb;
begin
  with t as (
    update public.metropolitano_descanso_solicitudes s
       set correo_tomado = now()
     where s.origen = 'formulario' and s.correo_en is null and s.correo_intentos < 3
       and s.para is not null and s.token is not null
       and s.pedido_en > now() - interval '24 hours'
       and (s.correo_tomado is null or s.correo_tomado < now() - interval '5 minutes')
    returning s.*
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', t.id, 'token', t.token, 'para', t.para, 'torneo', t.torneo, 'motivo', t.motivo,
           'intentos', t.correo_intentos,
           'codigo', 'MET-' || lpad(p.numero::text, 4, '0'), 'nombre', p.nombre, 'apellidos', p.apellidos,
           'menor', p.nacimiento > date '2008-12-26',
           'rondas', (select jsonb_agg(jsonb_build_object('ronda', d.ronda, 'corte', interno.metropolitano_descanso_corte(d.torneo, d.ronda)) order by d.ronda)
                        from public.metropolitano_descansos d where d.solicitud = t.id))), '[]'::jsonb)
    into v
    from t join public.metropolitano_inscripciones p on p.id = t.inscripcion;
  return v;
end;
$$;
revoke execute on function public.metropolitano_descansos_tomar() from public, anon, authenticated;
grant execute on function public.metropolitano_descansos_tomar() to service_role;

-- 4. Lo que hace la persona (sin cuenta) ----------------------------------------

-- Pedir. Siempre contesta lo mismo si los datos están bien escritos, coincidan
-- o no con una inscripción: el correo es la única prueba.
create or replace function public.metropolitano_descanso_pedir(p_codigo text, p_nacimiento date, p_torneo text, p_rondas int[], p_motivo text, p_acepta boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_num int;
  v_torneo text := upper(btrim(coalesce(p_torneo, '')));
  v_rondas int[];
  v_motivo text := nullif(btrim(coalesce(p_motivo, '')), '');
  v_freno text;
  v_p public.metropolitano_inscripciones;
  v_env public.metropolitano_inscripciones;
  v_para text;
  v_sol uuid;
  r int;
begin
  if upper(btrim(coalesce(p_codigo, ''))) !~ '^(MET-?)?[0-9]{1,6}$' then
    return jsonb_build_object('ok', false, 'error', 'Escribe el código como viene en el gafete o en el correo de confirmación: MET-0012.');
  end if;
  if p_nacimiento is null or p_nacimiento < date '1920-01-01' or p_nacimiento > date '2024-01-01' then
    return jsonb_build_object('ok', false, 'error', 'Escribe la fecha de nacimiento del jugador.');
  end if;
  if v_torneo not in ('A', 'B', 'U14') then
    return jsonb_build_object('ok', false, 'error', 'Elige el torneo: el descanso se pide en el A, el B o el U14 (el Blitz no lleva).');
  end if;
  select array_agg(distinct x order by x) into v_rondas from unnest(coalesce(p_rondas, '{}')) x;
  if v_rondas is null or cardinality(v_rondas) = 0 then
    return jsonb_build_object('ok', false, 'error', 'Elige la ronda (o las dos rondas) en que no quieres ser emparejado.');
  end if;
  if cardinality(v_rondas) > 2 then
    return jsonb_build_object('ok', false, 'error', 'Se pueden pedir como mucho 2 descansos en todo el torneo.');
  end if;
  foreach r in array v_rondas loop
    if r < 1 or r > 7 then
      return jsonb_build_object('ok', false, 'error', 'El descanso se pide de la ronda 1 a la 7: en las dos últimas rondas no se da.');
    end if;
    if interno.metropolitano_descanso_corte(v_torneo, r) <= now() then
      return jsonb_build_object('ok', false, 'error', 'La ronda ' || r || ' ya no se puede pedir: el plazo vence cuando termina la ronda anterior. Habla con el árbitro en la sala.');
    end if;
  end loop;
  if char_length(coalesce(v_motivo, '')) > 500 then
    return jsonb_build_object('ok', false, 'error', 'El motivo es muy largo: 500 letras como mucho.');
  end if;
  if not coalesce(p_acepta, false) then
    return jsonb_build_object('ok', false, 'error', 'Marca la casilla de los datos personales para mandar la solicitud.');
  end if;

  v_num := regexp_replace(p_codigo, '[^0-9]', '', 'g')::int;
  v_freno := interno.frenar_envio_publico('descanso', 'metropolitano-descanso', 'met-' || v_num);
  if v_freno is not null then
    if v_freno like 'Ya recibimos%' then
      v_freno := 'Ya llegaron varias solicitudes con este código hoy. Si no te llega el correo, habla con el árbitro en la sala.';
    end if;
    return jsonb_build_object('ok', false, 'error', v_freno);
  end if;

  select p.* into v_p from public.metropolitano_inscripciones p
   where p.numero = v_num and p.estado = 'activa' and p.rol = 'jugador'
     and p.nacimiento = p_nacimiento
     and interno.metropolitano_clasico_de(p.torneos) = v_torneo;
  if not found then
    return jsonb_build_object('ok', true);
  end if;

  -- A quién: el correo propio del jugador mayor de edad; si es menor o no dio
  -- uno, el de quien lo inscribió (su encargado o el delegado).
  select e.* into v_env from public.metropolitano_inscripciones e where e.id = interno.metropolitano_principal(v_p.id);
  if v_p.nacimiento <= date '2008-12-26' and coalesce(v_p.correo, '') ~* '^[^@\s]+@[^@\s]+\.[a-z]{2,}$' then
    v_para := lower(btrim(v_p.correo));
  elsif coalesce(v_env.correo, '') ~* '^[^@\s]+@[^@\s]+\.[a-z]{2,}$' then
    v_para := lower(btrim(v_env.correo));
  elsif coalesce(v_p.correo, '') ~* '^[^@\s]+@[^@\s]+\.[a-z]{2,}$' then
    v_para := lower(btrim(v_p.correo));
  end if;
  if v_para is null then
    return jsonb_build_object('ok', true);
  end if;

  insert into public.metropolitano_descanso_solicitudes (inscripcion, torneo, motivo, origen, token, para)
  values (v_p.id, v_torneo, v_motivo, 'formulario', replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), v_para)
  returning id into v_sol;
  insert into public.metropolitano_descansos (solicitud, inscripcion, torneo, ronda)
  select v_sol, v_p.id, v_torneo, x from unnest(v_rondas) x;
  perform interno.metropolitano_descanso_tocar();
  return jsonb_build_object('ok', true);
end;
$$;
revoke execute on function public.metropolitano_descanso_pedir(text, date, text, int[], text, boolean) from public;
grant execute on function public.metropolitano_descanso_pedir(text, date, text, int[], text, boolean) to anon, authenticated;

-- Lo que ve quien abre el enlace del correo: de quién es, qué rondas pidió y
-- en qué quedó cada una, y los descansos que ya tiene confirmados.
create or replace function public.metropolitano_descanso_ver(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_s public.metropolitano_descanso_solicitudes;
  v_p public.metropolitano_inscripciones;
begin
  if coalesce(p_token, '') !~ '^[0-9a-f]{64}$' then
    return jsonb_build_object('ok', false, 'error', 'Este enlace no está completo: ábrelo otra vez desde el correo.');
  end if;
  select s.* into v_s from public.metropolitano_descanso_solicitudes s where s.token = p_token;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'Este enlace no sirve: puede que esté incompleto. Ábrelo otra vez desde el correo.');
  end if;
  select p.* into v_p from public.metropolitano_inscripciones p where p.id = v_s.inscripcion;
  return jsonb_build_object('ok', true,
    'codigo', 'MET-' || lpad(v_p.numero::text, 4, '0'),
    'nombre', btrim(coalesce(v_p.nombre, '') || ' ' || coalesce(v_p.apellidos, '')),
    'torneo', v_s.torneo, 'motivo', v_s.motivo, 'pedido_en', v_s.pedido_en,
    'vencida', v_s.pedido_en <= now() - interval '24 hours',
    'rondas', (select coalesce(jsonb_agg(jsonb_build_object(
                 'ronda', d.ronda, 'corte', interno.metropolitano_descanso_corte(d.torneo, d.ronda),
                 'abierta', interno.metropolitano_descanso_corte(d.torneo, d.ronda) > now(),
                 'confirmado_en', d.confirmado_en, 'cancelado_en', d.cancelado_en, 'cancelado_por', d.cancelado_por,
                 'ya_confirmada', d.confirmado_en is null and d.cancelado_en is null and exists (
                    select 1 from public.metropolitano_descansos o where o.inscripcion = d.inscripcion and o.ronda = d.ronda
                       and o.confirmado_en is not null and o.cancelado_en is null)
               ) order by d.ronda), '[]'::jsonb) from public.metropolitano_descansos d where d.solicitud = v_s.id),
    'confirmados', (select coalesce(jsonb_agg(d.ronda order by d.ronda), '[]'::jsonb) from public.metropolitano_descansos d
                     where d.inscripcion = v_s.inscripcion and d.confirmado_en is not null and d.cancelado_en is null),
    'maximo', 2);
end;
$$;
revoke execute on function public.metropolitano_descanso_ver(text) from public;
grant execute on function public.metropolitano_descanso_ver(text) to anon, authenticated;

-- Confirmar: las rondas de la solicitud que siguen en plazo, todas o ninguna
-- si con ellas pasa de 2. Una ronda ya confirmada por otra solicitud se deja.
create or replace function public.metropolitano_descanso_confirmar(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_s public.metropolitano_descanso_solicitudes;
  v_ya int;
  v_nuevas int[];
begin
  if coalesce(p_token, '') !~ '^[0-9a-f]{64}$' then
    return jsonb_build_object('ok', false, 'error', 'Este enlace no está completo: ábrelo otra vez desde el correo.');
  end if;
  select s.* into v_s from public.metropolitano_descanso_solicitudes s where s.token = p_token;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'Este enlace no sirve: ábrelo otra vez desde el correo.');
  end if;
  if v_s.pedido_en <= now() - interval '24 hours' then
    return jsonb_build_object('ok', false, 'error', 'Esta solicitud venció: se confirma en las 24 horas siguientes. Pídela otra vez en el formulario.');
  end if;
  -- Una solicitud a la vez por jugador: dos confirmaciones juntas no pasan de 2.
  perform 1 from public.metropolitano_inscripciones where id = v_s.inscripcion for update;
  select array_agg(d.ronda order by d.ronda) into v_nuevas
    from public.metropolitano_descansos d
   where d.solicitud = v_s.id and d.confirmado_en is null and d.cancelado_en is null
     and interno.metropolitano_descanso_corte(d.torneo, d.ronda) > now()
     and not exists (select 1 from public.metropolitano_descansos o where o.inscripcion = d.inscripcion and o.ronda = d.ronda
                       and o.confirmado_en is not null and o.cancelado_en is null);
  if v_nuevas is null then
    return jsonb_build_object('ok', false, 'error', 'No queda nada por confirmar en esta solicitud: ya está confirmada, cancelada o fuera de plazo.');
  end if;
  select count(*) into v_ya from public.metropolitano_descansos o
   where o.inscripcion = v_s.inscripcion and o.confirmado_en is not null and o.cancelado_en is null;
  if v_ya + cardinality(v_nuevas) > 2 then
    return jsonb_build_object('ok', false, 'error', 'Con esta solicitud pasarías de 2 descansos en el torneo (ya tienes ' || v_ya || ' confirmado' || case when v_ya = 1 then '' else 's' end || '). Cancela uno antes desde su correo, o habla con el árbitro.');
  end if;
  update public.metropolitano_descansos set confirmado_en = now()
   where solicitud = v_s.id and ronda = any(v_nuevas);
  return jsonb_build_object('ok', true, 'rondas', to_jsonb(v_nuevas));
end;
$$;
revoke execute on function public.metropolitano_descanso_confirmar(text) from public;
grant execute on function public.metropolitano_descanso_confirmar(text) to anon, authenticated;

-- Cancelar (el jugador se arrepiente): una ronda o toda la solicitud, mientras
-- siga en plazo. Sirve también para una pedida que no confirmó.
create or replace function public.metropolitano_descanso_cancelar(p_token text, p_ronda int default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_s public.metropolitano_descanso_solicitudes;
  v_n int;
begin
  if coalesce(p_token, '') !~ '^[0-9a-f]{64}$' then
    return jsonb_build_object('ok', false, 'error', 'Este enlace no está completo: ábrelo otra vez desde el correo.');
  end if;
  select s.* into v_s from public.metropolitano_descanso_solicitudes s where s.token = p_token;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'Este enlace no sirve: ábrelo otra vez desde el correo.');
  end if;
  update public.metropolitano_descansos d set cancelado_en = now(), cancelado_por = 'persona'
   where d.solicitud = v_s.id and d.cancelado_en is null and (p_ronda is null or d.ronda = p_ronda)
     and interno.metropolitano_descanso_corte(d.torneo, d.ronda) > now();
  get diagnostics v_n = row_count;
  if v_n = 0 then
    return jsonb_build_object('ok', false, 'error', 'No hay nada que cancelar a tiempo: pasado el plazo de la ronda, habla con el árbitro en la sala.');
  end if;
  return jsonb_build_object('ok', true, 'canceladas', v_n);
end;
$$;
revoke execute on function public.metropolitano_descanso_cancelar(text, int) from public;
grant execute on function public.metropolitano_descanso_cancelar(text, int) to anon, authenticated;

-- 5. Lo que hace el árbitro (administración) ------------------------------------

-- La lista: una fila por ronda pedida, con el jugador, su estado y quién la
-- cargó en Swiss-Manager. Sin el secreto.
create or replace function public.metropolitano_descansos_lista()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not coalesce((select public.soy_admin()), false) then
    raise exception 'Solo administración ve los descansos pedidos.' using errcode = '42501';
  end if;
  return (select coalesce(jsonb_agg(jsonb_build_object(
      'id', d.id, 'ronda', d.ronda, 'torneo', d.torneo,
      'codigo', 'MET-' || lpad(p.numero::text, 4, '0'), 'inscripcion', p.id,
      'nombre', btrim(coalesce(p.nombre, '') || ' ' || coalesce(p.apellidos, '')), 'nombre_fide', p.nombre_fide,
      'fide_id', p.fide_id, 'delegacion', p.delegacion,
      'origen', s.origen, 'motivo', s.motivo, 'para', s.para, 'pedido_en', s.pedido_en,
      'correo_en', s.correo_en, 'correo_error', s.correo_error,
      'confirmado_en', d.confirmado_en, 'cancelado_en', d.cancelado_en, 'cancelado_por', d.cancelado_por,
      'vencida', d.confirmado_en is null and d.cancelado_en is null
                 and (s.pedido_en <= now() - interval '24 hours' or interno.metropolitano_descanso_corte(d.torneo, d.ronda) <= now()),
      'corte', interno.metropolitano_descanso_corte(d.torneo, d.ronda),
      'cargado_en', d.cargado_en,
      'cancelado_quien', (select btrim(coalesce(f.full_name, '')) from public.profiles f where f.id = d.cancelado_quien),
      'cargado_por', (select btrim(coalesce(f.full_name, '')) from public.profiles f where f.id = d.cargado_por),
      'anotado_por', (select btrim(coalesce(f.full_name, '')) from public.profiles f where f.id = s.anotado_por)
    ) order by d.torneo, d.ronda, p.apellidos, p.nombre), '[]'::jsonb)
    from public.metropolitano_descansos d
    join public.metropolitano_descanso_solicitudes s on s.id = d.solicitud
    join public.metropolitano_inscripciones p on p.id = d.inscripcion);
end;
$$;
revoke execute on function public.metropolitano_descansos_lista() from public, anon;
grant execute on function public.metropolitano_descansos_lista() to authenticated;

-- «Cargado en Swiss-Manager» (o quitarlo, si fue un error).
create or replace function public.metropolitano_descanso_cargar(p_id uuid, p_cargado boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_n int;
begin
  if not coalesce((select public.soy_admin()), false) then
    raise exception 'Solo administración marca los descansos.' using errcode = '42501';
  end if;
  update public.metropolitano_descansos
     set cargado_en = case when coalesce(p_cargado, false) then now() end,
         cargado_por = case when coalesce(p_cargado, false) then (select auth.uid()) end
   where id = p_id and confirmado_en is not null and cancelado_en is null;
  get diagnostics v_n = row_count;
  if v_n = 0 then
    return jsonb_build_object('ok', false, 'error', 'Solo se carga un descanso confirmado y sin cancelar.');
  end if;
  return jsonb_build_object('ok', true);
end;
$$;
revoke execute on function public.metropolitano_descanso_cargar(uuid, boolean) from public, anon;
grant execute on function public.metropolitano_descanso_cargar(uuid, boolean) to authenticated;

-- Anular uno (la organización): queda cancelado, con quién lo hizo.
create or replace function public.metropolitano_descanso_anular(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_n int;
begin
  if not coalesce((select public.soy_admin()), false) then
    raise exception 'Solo administración anula los descansos.' using errcode = '42501';
  end if;
  update public.metropolitano_descansos
     set cancelado_en = now(), cancelado_por = 'organizacion', cancelado_quien = (select auth.uid())
   where id = p_id and cancelado_en is null;
  get diagnostics v_n = row_count;
  if v_n = 0 then
    return jsonb_build_object('ok', false, 'error', 'Ese descanso ya estaba cancelado.');
  end if;
  return jsonb_build_object('ok', true);
end;
$$;
revoke execute on function public.metropolitano_descanso_anular(uuid) from public, anon;
grant execute on function public.metropolitano_descanso_anular(uuid) to authenticated;

-- Anotar uno en la mesa (presencial, con el gafete o la cédula): ya confirmado,
-- con quién lo anotó. Mismas reglas de rondas y de máximo; el plazo lo decide
-- el árbitro, así que aquí no se mira.
create or replace function public.metropolitano_descanso_anotar(p_codigo text, p_ronda int, p_motivo text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_p public.metropolitano_inscripciones;
  v_torneo text;
  v_sol uuid;
  v_ya int;
begin
  if not coalesce((select public.soy_admin()), false) then
    raise exception 'Solo administración anota descansos en la mesa.' using errcode = '42501';
  end if;
  if upper(btrim(coalesce(p_codigo, ''))) !~ '^(MET-?)?[0-9]{1,6}$' then
    return jsonb_build_object('ok', false, 'error', 'Escribe el código del gafete: MET-0012.');
  end if;
  if p_ronda is null or p_ronda < 1 or p_ronda > 7 then
    return jsonb_build_object('ok', false, 'error', 'El descanso se da de la ronda 1 a la 7.');
  end if;
  select p.* into v_p from public.metropolitano_inscripciones p
   where p.numero = regexp_replace(p_codigo, '[^0-9]', '', 'g')::int and p.estado = 'activa' and p.rol = 'jugador';
  if not found then
    return jsonb_build_object('ok', false, 'error', 'No hay un jugador inscrito con ese código.');
  end if;
  v_torneo := interno.metropolitano_clasico_de(v_p.torneos);
  if v_torneo is null then
    return jsonb_build_object('ok', false, 'error', 'Ese jugador solo juega el Blitz: no lleva descanso.');
  end if;
  perform 1 from public.metropolitano_inscripciones where id = v_p.id for update;
  if exists (select 1 from public.metropolitano_descansos o where o.inscripcion = v_p.id and o.ronda = p_ronda
               and o.confirmado_en is not null and o.cancelado_en is null) then
    return jsonb_build_object('ok', false, 'error', 'Ese jugador ya tiene el descanso de la ronda ' || p_ronda || '.');
  end if;
  select count(*) into v_ya from public.metropolitano_descansos o
   where o.inscripcion = v_p.id and o.confirmado_en is not null and o.cancelado_en is null;
  if v_ya >= 2 then
    return jsonb_build_object('ok', false, 'error', 'Ese jugador ya tiene sus 2 descansos: anula uno antes.');
  end if;
  insert into public.metropolitano_descanso_solicitudes (inscripcion, torneo, motivo, origen, anotado_por)
  values (v_p.id, v_torneo, nullif(left(btrim(coalesce(p_motivo, '')), 500), ''), 'mesa', (select auth.uid()))
  returning id into v_sol;
  insert into public.metropolitano_descansos (solicitud, inscripcion, torneo, ronda, confirmado_en)
  values (v_sol, v_p.id, v_torneo, p_ronda, now());
  return jsonb_build_object('ok', true, 'torneo', v_torneo,
    'nombre', btrim(coalesce(v_p.nombre, '') || ' ' || coalesce(v_p.apellidos, '')));
end;
$$;
revoke execute on function public.metropolitano_descanso_anotar(text, int, text) from public, anon;
grant execute on function public.metropolitano_descanso_anotar(text, int, text) to authenticated;
