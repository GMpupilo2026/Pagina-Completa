-- El descanso pedido del Metropolitano, con las reglas que fijó el dueño
-- (22/12/2026). Las de antes (medio punto, como mucho 2, rondas 1 a 7, hasta que
-- termina la ronda anterior) no salían de las bases del torneo. Ahora:
-- - Vale CERO puntos: solo evita el emparejamiento.
-- - Se piden los que se quieran, en cualquier ronda (de la 1 a la 9), en el A,
--   el B y el U14. Sin máximo.
-- - Hasta 1 hora antes de que empiece la ronda, y nunca si su emparejamiento ya
--   salió (aunque falte más de una hora). Lo mismo para confirmar y cancelar.
--
-- CÓMO SE SABE QUE UNA RONDA YA SALIÓ (interno.metropolitano_ronda_salio)
-- 1. Administración lo marca en Inscritos con «La ronda ya salió»
--    (metropolitano_descanso_cierres).
-- 2. O la mesa del árbitro ya la leyó de chess-results
--    (centroamericano_lecturas). Es un respaldo: solo se lee si alguien abre la
--    mesa. La lectura guarda la última ronda y sus mesas SIN resultado; una
--    ronda con la lista vacía no cuenta como salida (si es porque ya terminó,
--    la hora la cerró antes), y una ronda mayor cierra las anteriores.
--
-- La anotada en la mesa por el árbitro sigue sin mirar el plazo: lo decide él.
-- Ver «El descanso pedido» en docs/decisiones/cuentas-y-formularios.md.

-- 1. Cualquier ronda ------------------------------------------------------------
alter table public.metropolitano_descansos drop constraint metropolitano_descansos_ronda_check;
alter table public.metropolitano_descansos add constraint metropolitano_descansos_ronda_check check (ronda between 1 and 9);

-- 2. Las rondas que administración marcó como salidas -----------------------------
create table public.metropolitano_descanso_cierres (
  torneo      text not null check (torneo in ('A', 'B', 'U14')),
  ronda       int not null check (ronda between 1 and 9),
  cerrada_en  timestamptz not null default now(),
  cerrada_por uuid references auth.users(id) on delete set null,
  primary key (torneo, ronda)
);
alter table public.metropolitano_descanso_cierres enable row level security;
revoke all on public.metropolitano_descanso_cierres from anon, authenticated;

-- 3. El plazo ---------------------------------------------------------------------

-- Una hora antes de cada ronda. Las horas son las de HORARIOS de
-- js/metropolitano-reglas.js (verificar-metropolitano-descanso.js las compara).
create or replace function interno.metropolitano_descanso_corte(p_torneo text, p_ronda int)
returns timestamptz
language sql
immutable
set search_path = ''
as $$
  select h.inicio - interval '1 hour' from (values
    ('A', 1, timestamptz '2026-12-26 09:00-06'), ('A', 2, timestamptz '2026-12-26 16:00-06'), ('A', 3, timestamptz '2026-12-27 09:00-06'),
    ('A', 4, timestamptz '2026-12-27 16:00-06'), ('A', 5, timestamptz '2026-12-28 09:00-06'), ('A', 6, timestamptz '2026-12-28 16:00-06'),
    ('A', 7, timestamptz '2026-12-29 09:00-06'), ('A', 8, timestamptz '2026-12-29 16:00-06'), ('A', 9, timestamptz '2026-12-30 09:00-06'),
    ('B', 1, timestamptz '2026-12-26 10:00-06'), ('B', 2, timestamptz '2026-12-26 15:00-06'), ('B', 3, timestamptz '2026-12-27 10:00-06'),
    ('B', 4, timestamptz '2026-12-27 15:00-06'), ('B', 5, timestamptz '2026-12-28 10:00-06'), ('B', 6, timestamptz '2026-12-28 15:00-06'),
    ('B', 7, timestamptz '2026-12-29 10:00-06'), ('B', 8, timestamptz '2026-12-29 15:00-06'), ('B', 9, timestamptz '2026-12-30 10:00-06'),
    ('U14', 1, timestamptz '2026-12-27 09:00-06'), ('U14', 2, timestamptz '2026-12-27 13:00-06'), ('U14', 3, timestamptz '2026-12-27 16:00-06'),
    ('U14', 4, timestamptz '2026-12-28 09:00-06'), ('U14', 5, timestamptz '2026-12-28 13:00-06'), ('U14', 6, timestamptz '2026-12-29 09:00-06'),
    ('U14', 7, timestamptz '2026-12-29 13:00-06'), ('U14', 8, timestamptz '2026-12-29 16:00-06'), ('U14', 9, timestamptz '2026-12-30 09:00-06')
  ) as h(torneo, ronda, inicio)
  where h.torneo = p_torneo and h.ronda = p_ronda;
$$;
revoke execute on function interno.metropolitano_descanso_corte(text, int) from public, anon, authenticated;

create or replace function interno.metropolitano_ronda_salio(p_torneo text, p_ronda int)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.metropolitano_descanso_cierres c where c.torneo = p_torneo and c.ronda = p_ronda)
      or exists (select 1 from public.centroamericano_torneos t
                   join public.centroamericano_lecturas l on l.tnr = t.tnr
                  where t.evento = 'Metropolitano 2026' and not coalesce(t.prueba, false) and not coalesce(t.archivado, false)
                    and t.categoria = case p_torneo when 'U14' then 'Sub-14' else p_torneo end
                    and (l.ronda > p_ronda
                         or (l.ronda = p_ronda and case when jsonb_typeof(l.mesas) = 'array' then jsonb_array_length(l.mesas) > 0 else false end)));
$$;
revoke execute on function interno.metropolitano_ronda_salio(text, int) from public, anon, authenticated;

create or replace function interno.metropolitano_descanso_abierta(p_torneo text, p_ronda int)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(interno.metropolitano_descanso_corte(p_torneo, p_ronda) > now(), false)
     and not interno.metropolitano_ronda_salio(p_torneo, p_ronda);
$$;
revoke execute on function interno.metropolitano_descanso_abierta(text, int) from public, anon, authenticated;

-- Las rondas que ya salieron, para apagarlas en el formulario. No dice nada de
-- nadie: el emparejamiento es público. «a_mano»: la marcó administración.
create or replace function public.metropolitano_descanso_salidas()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('torneo', t, 'ronda', r,
           'a_mano', exists (select 1 from public.metropolitano_descanso_cierres c where c.torneo = t and c.ronda = r)) order by t, r), '[]'::jsonb)
    from unnest(array['A', 'B', 'U14']) t cross join generate_series(1, 9) r
   where interno.metropolitano_ronda_salio(t, r);
$$;
revoke execute on function public.metropolitano_descanso_salidas() from public;
grant execute on function public.metropolitano_descanso_salidas() to anon, authenticated;

-- «La ronda ya salió» (o quitarlo, si fue un error): solo administración.
create or replace function public.metropolitano_descanso_cerrar_ronda(p_torneo text, p_ronda int, p_salio boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not coalesce((select public.soy_admin()), false) then
    raise exception 'Solo administración cierra una ronda.' using errcode = '42501';
  end if;
  if coalesce(p_torneo, '') not in ('A', 'B', 'U14') or p_ronda is null or p_ronda < 1 or p_ronda > 9 then
    return jsonb_build_object('ok', false, 'error', 'Elige el torneo y una ronda de la 1 a la 9.');
  end if;
  if coalesce(p_salio, false) then
    insert into public.metropolitano_descanso_cierres (torneo, ronda, cerrada_por)
    values (p_torneo, p_ronda, (select auth.uid())) on conflict (torneo, ronda) do nothing;
  else
    delete from public.metropolitano_descanso_cierres where torneo = p_torneo and ronda = p_ronda;
  end if;
  return jsonb_build_object('ok', true, 'salio', interno.metropolitano_ronda_salio(p_torneo, p_ronda));
end;
$$;
revoke execute on function public.metropolitano_descanso_cerrar_ronda(text, int, boolean) from public, anon;
grant execute on function public.metropolitano_descanso_cerrar_ronda(text, int, boolean) to authenticated;

-- 4. Las funciones de siempre, sin máximo y con el plazo nuevo (los permisos de
--    cada una se conservan al reemplazarla) --------------------------------------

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
  if interno.metropolitano_codigo_num(p_codigo) is null then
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
    return jsonb_build_object('ok', false, 'error', 'Elige la ronda (o las rondas) en que no quieres ser emparejado.');
  end if;
  foreach r in array v_rondas loop
    if r is null or r < 1 or r > 9 then
      return jsonb_build_object('ok', false, 'error', 'Elige rondas de la 1 a la 9.');
    end if;
    if interno.metropolitano_ronda_salio(v_torneo, r) then
      return jsonb_build_object('ok', false, 'error', 'La ronda ' || r || ' ya no se puede pedir: su emparejamiento ya salió. Habla con el árbitro en la sala.');
    end if;
    if interno.metropolitano_descanso_corte(v_torneo, r) <= now() then
      return jsonb_build_object('ok', false, 'error', 'La ronda ' || r || ' ya no se puede pedir: se pide hasta 1 hora antes de que empiece. Habla con el árbitro en la sala.');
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
                 'abierta', interno.metropolitano_descanso_abierta(d.torneo, d.ronda),
                 'salio', interno.metropolitano_ronda_salio(d.torneo, d.ronda),
                 'confirmado_en', d.confirmado_en, 'cancelado_en', d.cancelado_en, 'cancelado_por', d.cancelado_por,
                 'ya_confirmada', d.confirmado_en is null and d.cancelado_en is null and exists (
                    select 1 from public.metropolitano_descansos o where o.inscripcion = d.inscripcion and o.ronda = d.ronda
                       and o.confirmado_en is not null and o.cancelado_en is null)
               ) order by d.ronda), '[]'::jsonb) from public.metropolitano_descansos d where d.solicitud = v_s.id),
    'confirmados', (select coalesce(jsonb_agg(d.ronda order by d.ronda), '[]'::jsonb) from public.metropolitano_descansos d
                     where d.inscripcion = v_s.inscripcion and d.confirmado_en is not null and d.cancelado_en is null));
end;
$$;

create or replace function public.metropolitano_descanso_confirmar(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_s public.metropolitano_descanso_solicitudes;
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
  -- Una solicitud a la vez por jugador: dos confirmaciones juntas no chocan en la misma ronda.
  perform 1 from public.metropolitano_inscripciones where id = v_s.inscripcion for update;
  select array_agg(d.ronda order by d.ronda) into v_nuevas
    from public.metropolitano_descansos d
   where d.solicitud = v_s.id and d.confirmado_en is null and d.cancelado_en is null
     and interno.metropolitano_descanso_abierta(d.torneo, d.ronda)
     and not exists (select 1 from public.metropolitano_descansos o where o.inscripcion = d.inscripcion and o.ronda = d.ronda
                       and o.confirmado_en is not null and o.cancelado_en is null);
  if v_nuevas is null then
    return jsonb_build_object('ok', false, 'error', 'No queda nada por confirmar en esta solicitud: ya está confirmada, cancelada o fuera de plazo.');
  end if;
  update public.metropolitano_descansos set confirmado_en = now()
   where solicitud = v_s.id and ronda = any(v_nuevas);
  return jsonb_build_object('ok', true, 'rondas', to_jsonb(v_nuevas));
end;
$$;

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
     and interno.metropolitano_descanso_abierta(d.torneo, d.ronda);
  get diagnostics v_n = row_count;
  if v_n = 0 then
    return jsonb_build_object('ok', false, 'error', 'No hay nada que cancelar a tiempo: pasado el plazo de la ronda, habla con el árbitro en la sala.');
  end if;
  return jsonb_build_object('ok', true, 'canceladas', v_n);
end;
$$;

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
                 and (s.pedido_en <= now() - interval '24 hours' or not interno.metropolitano_descanso_abierta(d.torneo, d.ronda)),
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
begin
  if not coalesce((select public.soy_admin()), false) then
    raise exception 'Solo administración anota descansos en la mesa.' using errcode = '42501';
  end if;
  if interno.metropolitano_codigo_num(p_codigo) is null then
    return jsonb_build_object('ok', false, 'error', 'Escribe el código del gafete: MET-0012.');
  end if;
  if p_ronda is null or p_ronda < 1 or p_ronda > 9 then
    return jsonb_build_object('ok', false, 'error', 'Elige una ronda de la 1 a la 9.');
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
  insert into public.metropolitano_descanso_solicitudes (inscripcion, torneo, motivo, origen, anotado_por)
  values (v_p.id, v_torneo, nullif(left(btrim(coalesce(p_motivo, '')), 500), ''), 'mesa', (select auth.uid()))
  returning id into v_sol;
  insert into public.metropolitano_descansos (solicitud, inscripcion, torneo, ronda, confirmado_en)
  values (v_sol, v_p.id, v_torneo, p_ronda, now());
  return jsonb_build_object('ok', true, 'torneo', v_torneo,
    'nombre', btrim(coalesce(v_p.nombre, '') || ' ' || coalesce(v_p.apellidos, '')));
end;
$$;
