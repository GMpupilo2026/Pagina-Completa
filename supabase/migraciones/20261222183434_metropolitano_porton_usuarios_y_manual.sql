-- Metropolitano 2026: el portón del parqueo, para usarlo de verdad.
--
-- Pedido del dueño (22/12/2026), desde el portón (metropolitano-porton.html):
-- «crear usuarios que la puedan usar oficialmente» y «si alguien llega y no
-- tiene acceso, poder agregar la placa y el nombre manual y el celular para
-- ponerse en contacto y cobrarle luego, así todo va más rápido y no se atrasa
-- el ingreso».
--
-- 1. UN USUARIO ES UNA CUENTA DE metropolitano_dispositivos CON «usuario»: la
--    misma tarea única, el mismo permiso (metropolitano_dispositivo_puede mira
--    que esté encendida y que la sesión siga viva), pero entra con usuario y
--    contraseña desde su propio celular en vez del código QR. La crea la Edge
--    Function metropolitano-dispositivos. metropolitano_dispositivo_yo dice
--    ahora también el usuario.
-- 2. LOS CARROS SIN PARQUEO QUE SE DEJARON PASAR (metropolitano_parqueo_manual):
--    placa, nombre, celular, a qué hora y lo que deben (el precio por día de
--    ese momento). Una placa, una vez por día (índice único, no un if). Nadie
--    lee ni escribe la tabla directo:
--      - metropolitano_parqueo_manual_anotar: quien puede usar el portón, y
--        solo un día de parqueo;
--      - metropolitano_parqueo_manual_porton: lo justo para el portón (la
--        placa, el nombre, el día y si ya pagó; NO el celular);
--      - metropolitano_parqueo_por_cobrar: la lista entera con el celular,
--        para administración, el equipo organizador y tesorería;
--      - metropolitano_parqueo_manual_cobrado y _quitar: administración y
--        tesorería.
--    Lleva la bitácora (dinero) y va en VIGILADAS.
--
-- Ver «El portón, con usuarios y de forma horizontal» en
-- docs/decisiones/cuentas-y-formularios.md.

-- ---------------------------------------------------------------- 1. los usuarios
alter table public.metropolitano_dispositivos
  add column usuario text unique check (usuario ~ '^[a-z0-9.]{2,60}$');
comment on column public.metropolitano_dispositivos.usuario is
  'Con qué usuario entra la persona (sin el dominio). Nulo: es un celular de la organización, que se vincula con el código QR.';
grant select (usuario) on public.metropolitano_dispositivos to authenticated;

drop trigger auditar on public.metropolitano_dispositivos;
create trigger auditar after insert or delete or update on public.metropolitano_dispositivos
  for each row execute function interno.auditar('numero', 'nombre', 'usuario', 'funcion', 'persona_id', 'activo', 'bloqueado', 'vinculado_en');

do $bloque$
declare
  v_viejo constant text := '''numero'', v.numero, ''nombre'', v.nombre,';
  v_def text := pg_get_functiondef('public.metropolitano_dispositivo_yo(jsonb)'::regprocedure);
begin
  if (length(v_def) - length(replace(v_def, v_viejo, ''))) / length(v_viejo) <> 1 then
    raise exception 'metropolitano_dispositivo_yo no trae la línea esperada una sola vez: no se toca';
  end if;
  execute replace(v_def, v_viejo, v_viejo || ' ''usuario'', v.usuario,');
end;
$bloque$;

-- ---------------------------------------------------------------- 2. los carros por cobrar
create table public.metropolitano_parqueo_manual (
  id uuid primary key default gen_random_uuid(),
  dia date not null,
  placa text not null check (placa ~ '^[A-Z0-9]{2,10}$'),
  nombre text not null check (char_length(nombre) between 2 and 80),
  telefono text not null check (telefono ~ '^\+?[0-9]{8,15}$'),
  inscripcion uuid references public.metropolitano_inscripciones (id) on delete set null,
  monto_crc int not null check (monto_crc >= 0),
  entro timestamptz not null default now(),
  por uuid references auth.users (id) on delete set null,
  cobrado_en timestamptz,
  cobrado_por uuid references auth.users (id) on delete set null,
  constraint metropolitano_parqueo_manual_una_por_dia unique (dia, placa)
);
create index metropolitano_parqueo_manual_inscripcion on public.metropolitano_parqueo_manual (inscripcion);
comment on table public.metropolitano_parqueo_manual is
  'Los carros sin parqueo apartado que el portón dejó pasar, para cobrarles después. Solo se lee y se escribe por sus funciones.';
alter table public.metropolitano_parqueo_manual enable row level security;
revoke all on public.metropolitano_parqueo_manual from public, anon, authenticated;
create trigger auditar after insert or delete or update on public.metropolitano_parqueo_manual
  for each row execute function interno.auditar('dia', 'placa', 'monto_crc', 'cobrado_en', 'cobrado_por');

create function public.metropolitano_parqueo_manual_anotar(p_placa text, p_nombre text, p_telefono text)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_placa text := upper(regexp_replace(coalesce(p_placa, ''), '[^A-Za-z0-9]', '', 'g'));
  v_nombre text := btrim(regexp_replace(coalesce(p_nombre, ''), '\s+', ' ', 'g'));
  v_tel text := regexp_replace(coalesce(p_telefono, ''), '[^0-9+]', '', 'g');
  v_dia date := (now() at time zone 'America/Costa_Rica')::date;
  v_r public.metropolitano_inscripciones;
  v_e public.metropolitano_parqueo_entradas;
  v_nueva boolean;
  v public.metropolitano_parqueo_manual;
begin
  if not coalesce((select interno.metropolitano_puede('porton')), false) then
    raise exception 'Solo administración, el equipo organizador y los usuarios del portón anotan carros.' using errcode = '42501';
  end if;
  if v_placa !~ '^[A-Z0-9]{2,10}$' then
    return jsonb_build_object('ok', false, 'estado', 'datos', 'error', 'Escribe la placa: de 2 a 10 letras y números.');
  end if;
  if char_length(v_nombre) < 2 or char_length(v_nombre) > 80 then
    return jsonb_build_object('ok', false, 'estado', 'datos', 'error', 'Escribe el nombre (de 2 a 80 letras).');
  end if;
  if v_tel !~ '^\+?[0-9]{8,15}$' then
    return jsonb_build_object('ok', false, 'estado', 'datos', 'error', 'Escribe el celular completo: 8 números, o con el código del país.');
  end if;
  if not exists (select 1 from interno.metropolitano_parqueo_dias() as d(dia) where d.dia = v_dia) then
    return jsonb_build_object('ok', false, 'estado', 'otro_dia', 'error', 'Hoy no hay parqueo del torneo: no se anota nada.');
  end if;
  -- Si tiene el espacio apartado hoy y sin usar, no debe nada: entra como siempre.
  select * into v_r from public.metropolitano_inscripciones m
   where m.parqueo and m.estado = 'activa' and (m.placa = v_placa or m.placa2 = v_placa);
  if found and v_r.pago_estado = 'verificado' and v_dia = any (v_r.parqueo_dias) then
    select * into v_e from public.metropolitano_parqueo_entradas e where e.inscripcion = v_r.id and e.dia = v_dia;
    if not found or v_e.placa = v_placa then
      return jsonb_build_object('ok', false, 'estado', 'tiene_acceso', 'error', 'La placa ' || v_placa || ' sí tiene acceso hoy: no hay que cobrarle.');
    end if;
  end if;
  insert into public.metropolitano_parqueo_manual (dia, placa, nombre, telefono, inscripcion, monto_crc, por)
  values (v_dia, v_placa, v_nombre, v_tel, v_r.id, coalesce((select p.precio_crc_dia from public.metropolitano_parqueo p where p.id), 0), (select auth.uid()))
  on conflict (dia, placa) do nothing;
  v_nueva := found;
  select * into v from public.metropolitano_parqueo_manual x where x.dia = v_dia and x.placa = v_placa;
  return jsonb_build_object('ok', true, 'estado', case when v_nueva then 'anotado' else 'ya_estaba' end,
    'fila', jsonb_build_object('id', v.id, 'dia', v.dia, 'placa', v.placa, 'nombre', v.nombre, 'entro', v.entro, 'cobrado', v.cobrado_en is not null));
end;
$function$;
revoke execute on function public.metropolitano_parqueo_manual_anotar(text, text, text) from public, anon;
grant execute on function public.metropolitano_parqueo_manual_anotar(text, text, text) to authenticated;

-- Lo justo para el portón: quién ya pasó así y si quedó debiendo. Sin el celular.
create function public.metropolitano_parqueo_manual_porton()
returns jsonb
language plpgsql
stable security definer
set search_path to ''
as $function$
begin
  if not coalesce((select interno.metropolitano_puede('porton')), false) then
    raise exception 'Solo administración, el equipo organizador y los usuarios del portón ven esta lista.' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', m.id, 'dia', m.dia, 'placa', m.placa, 'nombre', m.nombre, 'entro', m.entro, 'cobrado', m.cobrado_en is not null) order by m.entro)
      from public.metropolitano_parqueo_manual m), '[]'::jsonb);
end;
$function$;
revoke execute on function public.metropolitano_parqueo_manual_porton() from public, anon;
grant execute on function public.metropolitano_parqueo_manual_porton() to authenticated;

-- La lista para cobrar, con el celular.
create function public.metropolitano_parqueo_por_cobrar()
returns jsonb
language plpgsql
stable security definer
set search_path to ''
as $function$
begin
  if not coalesce((select interno.metropolitano_en_equipo()) or (select interno.metropolitano_soy_tesoreria()), false) then
    raise exception 'Solo administración, el equipo organizador y tesorería ven los parqueos por cobrar.' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'puede_cobrar', coalesce((select public.soy_admin()) or (select interno.metropolitano_soy_tesoreria()), false),
    'filas', coalesce((
      select jsonb_agg(jsonb_build_object('id', m.id, 'dia', m.dia, 'placa', m.placa, 'nombre', m.nombre, 'telefono', m.telefono,
               'monto_crc', m.monto_crc, 'entro', m.entro, 'cobrado_en', m.cobrado_en,
               'codigo', (select 'MET-' || lpad(i.numero::text, 4, '0') from public.metropolitano_inscripciones i where i.id = m.inscripcion),
               'por', (select d.nombre from public.metropolitano_dispositivos d where d.persona_id = m.por))
             order by m.entro desc)
        from public.metropolitano_parqueo_manual m), '[]'::jsonb));
end;
$function$;
revoke execute on function public.metropolitano_parqueo_por_cobrar() from public, anon;
grant execute on function public.metropolitano_parqueo_por_cobrar() to authenticated;

create function public.metropolitano_parqueo_manual_cobrado(p_id uuid, p_cobrado boolean)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_en timestamptz;
begin
  if not coalesce((select public.soy_admin()) or (select interno.metropolitano_soy_tesoreria()), false) then
    raise exception 'Solo administración y tesorería marcan un parqueo como cobrado.' using errcode = '42501';
  end if;
  if p_cobrado is null then
    raise exception 'Falta decir si se cobró o no.';
  end if;
  update public.metropolitano_parqueo_manual
     set cobrado_en = case when p_cobrado then coalesce(cobrado_en, now()) end,
         cobrado_por = case when p_cobrado then coalesce(cobrado_por, (select auth.uid())) end
   where id = p_id;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'Ese carro ya no está en la lista.');
  end if;
  select cobrado_en into v_en from public.metropolitano_parqueo_manual where id = p_id;
  return jsonb_build_object('ok', true, 'cobrado_en', v_en);
end;
$function$;
revoke execute on function public.metropolitano_parqueo_manual_cobrado(uuid, boolean) from public, anon;
grant execute on function public.metropolitano_parqueo_manual_cobrado(uuid, boolean) to authenticated;

create function public.metropolitano_parqueo_manual_quitar(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
begin
  if not coalesce((select public.soy_admin()) or (select interno.metropolitano_soy_tesoreria()), false) then
    raise exception 'Solo administración y tesorería quitan un carro de la lista por cobrar.' using errcode = '42501';
  end if;
  delete from public.metropolitano_parqueo_manual where id = p_id;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'Ese carro ya no está en la lista.');
  end if;
  return jsonb_build_object('ok', true);
end;
$function$;
revoke execute on function public.metropolitano_parqueo_manual_quitar(uuid) from public, anon;
grant execute on function public.metropolitano_parqueo_manual_quitar(uuid) to authenticated;
