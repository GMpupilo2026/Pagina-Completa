-- Metropolitano 2026: el parqueo por día, con dos placas y la entrada anotada.
--
-- Pedido del dueño (27/11/2026):
--   «permitir poder agregar al menos 2 placas de vehículo en caso de ir con un
--   carro diferente, pero que cuando se ingrese con una en el sistema salga que
--   ya ingresó ese cupo»; «el precio por vehículo es de 1500 colones por día,
--   aplica para moto y carro»; «que indique qué días exactamente ocupa el
--   espacio y así le queda apartado ese día, la cantidad de espacios es por día
--   y no necesariamente ocupan todos cada persona».
--
-- 1. EL PRECIO, EN COLONES POR DÍA (metropolitano_parqueo.precio_crc_dia, 1500
--    para carro o moto). Lo demás de la inscripción se cuenta en dólares, así
--    que el parqueo de una persona es round(días × colones / 460, 2) dólares
--    (interno.metropolitano_parqueo_usd, la misma cuenta que
--    js/metropolitano-reglas.js, parqueoUsd). precio_usd queda sin uso.
-- 2. LOS DÍAS: quien pide parqueo marca qué días lo usa
--    (metropolitano_inscripciones.parqueo_dias), de los días del torneo
--    (interno.metropolitano_parqueo_dias(): del 26 al 30 de diciembre; la misma
--    lista que DIAS_PARQUEO en js/metropolitano-reglas.js). Los espacios
--    (cupos) son POR DÍA: un día se llena cuando lo apartaron tantas
--    inscripciones con el pago verificado como cupos hay; los otros días siguen
--    abiertos. La fila del parqueo se bloquea al contar, como antes.
-- 3. DOS PLACAS: la de siempre (placa) y otra opcional (placa2), por si un día
--    viene en otro vehículo. Es UN espacio por día: entra un vehículo a la vez.
--    Ninguna placa puede estar en dos inscripciones activas, en ninguna de las
--    dos columnas (los índices únicos cuidan cada columna; el cruce lo revisan
--    inscribir y corregir con la fila del parqueo bloqueada).
-- 4. LA ENTRADA AL PARQUEO (metropolitano_parqueo_entradas, una fila por
--    inscripción y día, con la placa que entró y a qué hora): en la entrada,
--    administración busca la placa (metropolitano_parqueo_entrada). Si ese día
--    el espacio ya se usó con la OTRA placa, la base contesta «ya ingresó ese
--    cupo» y no anota nada; con la misma placa, es el mismo vehículo que vuelve.
--    La clave primaria (inscripción, día) es la que garantiza una sola entrada
--    por día, no un if.
--
-- Hoy hay 1 inscripción y ninguna con parqueo: nada que pasar de un modelo al
-- otro. Las funciones que ya existen se cambian con reemplazos de texto sobre
-- su definición en la base (como 20261127191452_metropolitano_albergue_oficio):
-- cada reemplazo tiene que encontrar su texto, o la migración falla.
--
-- Ver «El parqueo por día» en docs/decisiones/cuentas-y-formularios.md.

-- ------------------------------------------------------------- 1. las columnas
alter table public.metropolitano_parqueo
  add column precio_crc_dia int not null default 1500 check (precio_crc_dia >= 0 and precio_crc_dia <= 20000);
update public.metropolitano_parqueo set precio_crc_dia = 1500 where id;
drop trigger auditar on public.metropolitano_parqueo;
create trigger auditar after insert or delete or update on public.metropolitano_parqueo
  for each row execute function interno.auditar('precio_crc_dia', 'cupos', 'activo');

alter table public.metropolitano_inscripciones
  add column placa2 text check (placa2 ~ '^[A-Z0-9]{2,10}$'),
  add column parqueo_dias date[] not null default '{}',
  add constraint metropolitano_placas_distintas check (placa2 is null or placa2 <> placa),
  add constraint metropolitano_parqueo_con_dias check (not parqueo or cardinality(parqueo_dias) > 0),
  add constraint metropolitano_placa2_con_parqueo check (placa2 is null or parqueo);
create unique index metropolitano_una_placa2 on public.metropolitano_inscripciones (placa2)
  where placa2 is not null and estado = 'activa';

-- ------------------------------------------------------------- 2. las cuentas
-- Los días en que se puede pedir parqueo: los del torneo.
create or replace function interno.metropolitano_parqueo_dias()
returns setof date
language sql
immutable
as $$
  select d::date from generate_series(date '2026-12-26', date '2026-12-30', interval '1 day') d;
$$;
revoke execute on function interno.metropolitano_parqueo_dias() from public, anon, authenticated;

-- El parqueo de una persona en dólares: días × colones por día, al tipo de cambio de las bases.
create or replace function interno.metropolitano_parqueo_usd(p_dias int, p_crc int)
returns numeric
language sql
immutable
as $$
  select round(greatest(coalesce(p_dias, 0), 0) * greatest(coalesce(p_crc, 0), 0) / 460.0, 2);
$$;
revoke execute on function interno.metropolitano_parqueo_usd(int, int) from public, anon, authenticated;

-- Los espacios ya apartados de cada día: los de las inscripciones activas con
-- el pago verificado (como las camas: 20261118134428_metropolitano_solo_pago_verificado).
create or replace function interno.metropolitano_parqueo_por_dia()
returns table (dia date, usados int)
language sql
stable
security definer
set search_path = public
as $$
  select d.dia, (select count(*)::int from public.metropolitano_inscripciones m
                  where m.parqueo and m.estado = 'activa' and m.pago_estado = 'verificado' and d.dia = any (m.parqueo_dias))
    from interno.metropolitano_parqueo_dias() as d(dia);
$$;
revoke execute on function interno.metropolitano_parqueo_por_dia() from public, anon, authenticated;

-- El día más lleno (lo que no puede bajar de los cupos).
create or replace function interno.metropolitano_parqueo_usados()
returns int
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(max(usados), 0) from interno.metropolitano_parqueo_por_dia();
$$;
revoke execute on function interno.metropolitano_parqueo_usados() from public, anon, authenticated;

-- ------------------------------------------------------------- 3. ver y configurar
-- Para la página de inscripción (sin cuenta): si se ofrece, el precio por día
-- y cuántos espacios quedan cada día. Con todos los días llenos, «disponible»
-- es falso y la página no lo ofrece.
create or replace function public.metropolitano_parqueo_ver()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v public.metropolitano_parqueo%rowtype;
  v_dias jsonb;
  v_hay boolean;
begin
  select * into v from public.metropolitano_parqueo where id;
  select coalesce(jsonb_agg(jsonb_build_object('dia', u.dia, 'quedan', greatest(coalesce(v.cupos, 0) - u.usados, 0)) order by u.dia), '[]'::jsonb),
         coalesce(bool_or(coalesce(v.cupos, 0) - u.usados > 0), false)
    into v_dias, v_hay
    from interno.metropolitano_parqueo_por_dia() u;
  if not coalesce(v.activo, false) then
    return jsonb_build_object('disponible', false, 'precio_crc_dia', null, 'precio_usd_dia', null, 'dias', '[]'::jsonb);
  end if;
  return jsonb_build_object('disponible', v_hay,
    'precio_crc_dia', v.precio_crc_dia, 'precio_usd_dia', interno.metropolitano_parqueo_usd(1, v.precio_crc_dia),
    'dias', v_dias);
end;
$$;
revoke execute on function public.metropolitano_parqueo_ver() from public;
grant execute on function public.metropolitano_parqueo_ver() to anon, authenticated;

-- Para administración: cómo está y cuántos espacios se apartaron cada día.
create or replace function public.metropolitano_parqueo_estado()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v public.metropolitano_parqueo%rowtype;
begin
  if not coalesce(public.soy_admin(), false) then
    raise exception 'Solo administración ve el parqueo.';
  end if;
  select * into v from public.metropolitano_parqueo where id;
  return jsonb_build_object('precio_crc_dia', v.precio_crc_dia, 'cupos', v.cupos, 'activo', v.activo,
    'usados', interno.metropolitano_parqueo_usados(),
    'por_dia', (select coalesce(jsonb_agg(jsonb_build_object('dia', u.dia, 'usados', u.usados) order by u.dia), '[]'::jsonb) from interno.metropolitano_parqueo_por_dia() u),
    'actualizado', v.actualizado);
end;
$$;
revoke execute on function public.metropolitano_parqueo_estado() from public, anon;
grant execute on function public.metropolitano_parqueo_estado() to authenticated;

-- Para administración: el precio por día en colones, los espacios por día y
-- si se ofrece. Los espacios no pueden quedar por debajo del día más lleno.
drop function public.metropolitano_parqueo_configurar(numeric, int, boolean);
create or replace function public.metropolitano_parqueo_configurar(p_precio_crc int, p_cupos int, p_activo boolean)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_usados int;
begin
  if not coalesce(public.soy_admin(), false) then
    raise exception 'Solo administración configura el parqueo.';
  end if;
  if p_precio_crc is null or p_precio_crc < 0 or p_precio_crc > 20000 then
    raise exception 'El precio por día va de ₡0 a ₡20 000.';
  end if;
  if p_cupos is null or p_cupos < 0 or p_cupos > 5000 then
    raise exception 'Los espacios van de 0 a 5000.';
  end if;
  perform 1 from public.metropolitano_parqueo where id for update;
  v_usados := interno.metropolitano_parqueo_usados();
  if p_cupos < v_usados then
    raise exception 'Hay un día con % espacios apartados: los espacios por día no pueden ser menos.', v_usados;
  end if;
  update public.metropolitano_parqueo
     set precio_crc_dia = p_precio_crc, cupos = p_cupos, activo = coalesce(p_activo, false),
         actualizado = now(), actualizado_por = auth.uid()
   where id;
  return public.metropolitano_parqueo_estado();
end;
$$;
revoke execute on function public.metropolitano_parqueo_configurar(int, int, boolean) from public, anon;
grant execute on function public.metropolitano_parqueo_configurar(int, int, boolean) to authenticated;

-- ------------------------------------------------------------- 4. la entrada
create table public.metropolitano_parqueo_entradas (
  inscripcion uuid not null references public.metropolitano_inscripciones(id) on delete cascade,
  dia         date not null,
  placa       text not null check (placa ~ '^[A-Z0-9]{2,10}$'),
  entro       timestamptz not null default now(),
  por         uuid references public.profiles(id) on delete set null,
  -- Un espacio, una entrada por día: lo garantiza la clave, no un if.
  primary key (inscripcion, dia)
);
alter table public.metropolitano_parqueo_entradas enable row level security;
create policy metropolitano_parqueo_entradas_ver on public.metropolitano_parqueo_entradas for select to authenticated
  using ((select public.soy_admin()));
-- Nadie la escribe desde afuera: la escribe metropolitano_parqueo_entrada.
revoke all on table public.metropolitano_parqueo_entradas from anon;
revoke insert, update, delete, truncate, references, trigger on table public.metropolitano_parqueo_entradas from authenticated;
grant select on table public.metropolitano_parqueo_entradas to authenticated;

-- En la entrada del parqueo: llega un vehículo, se busca su placa.
--   entra         -> se anota: es el primer vehículo de ese espacio hoy.
--   misma_placa   -> ese vehículo ya entró hoy (sale y vuelve): no se anota otra vez.
--   ya_ingreso    -> ese espacio ya entró hoy con la OTRA placa: «ya ingresó ese cupo».
--   otro_dia      -> no apartó hoy (dice qué días sí).
--   sin_verificar -> el pago no está verificado: no tiene el espacio apartado.
--   sin_parqueo   -> esa placa no tiene parqueo.
-- p_dia es para probar fuera de los días del torneo; sin él, hoy en Costa Rica.
create or replace function public.metropolitano_parqueo_entrada(p_placa text, p_dia date default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_placa text := upper(regexp_replace(coalesce(p_placa, ''), '[^A-Za-z0-9]', '', 'g'));
  v_dia date := coalesce(p_dia, (now() at time zone 'America/Costa_Rica')::date);
  v_r public.metropolitano_inscripciones;
  v_e public.metropolitano_parqueo_entradas;
  v_quien jsonb;
begin
  if not coalesce(public.soy_admin(), false) then
    raise exception 'Solo administración anota la entrada al parqueo.' using errcode = '42501';
  end if;
  if v_placa !~ '^[A-Z0-9]{2,10}$' then
    return jsonb_build_object('ok', false, 'estado', 'sin_parqueo', 'placa', v_placa, 'error', 'Escribe la placa: de 2 a 10 letras y números.');
  end if;
  select * into v_r from public.metropolitano_inscripciones m
   where m.parqueo and m.estado = 'activa' and (m.placa = v_placa or m.placa2 = v_placa)
   for update;
  if not found then
    return jsonb_build_object('ok', false, 'estado', 'sin_parqueo', 'placa', v_placa, 'error', 'La placa ' || v_placa || ' no tiene parqueo en ninguna inscripción.');
  end if;
  v_quien := jsonb_build_object('id', v_r.id, 'codigo', 'MET-' || lpad(v_r.numero::text, 4, '0'), 'nombre', v_r.nombre || ' ' || v_r.apellidos,
    'placa', v_r.placa, 'placa2', v_r.placa2, 'dias', to_jsonb(v_r.parqueo_dias), 'dia', v_dia);
  if v_r.pago_estado <> 'verificado' then
    return v_quien || jsonb_build_object('ok', false, 'estado', 'sin_verificar', 'placa_leida', v_placa,
      'error', 'El pago de esta inscripción no está verificado: no tiene el espacio apartado.');
  end if;
  if not v_dia = any (v_r.parqueo_dias) then
    return v_quien || jsonb_build_object('ok', false, 'estado', 'otro_dia', 'placa_leida', v_placa,
      'error', 'Hoy no tiene el espacio apartado.');
  end if;
  select * into v_e from public.metropolitano_parqueo_entradas e where e.inscripcion = v_r.id and e.dia = v_dia;
  if found then
    return v_quien || jsonb_build_object('ok', v_e.placa = v_placa, 'estado', case when v_e.placa = v_placa then 'misma_placa' else 'ya_ingreso' end,
      'placa_leida', v_placa, 'entro', v_e.entro, 'entro_placa', v_e.placa,
      'error', case when v_e.placa <> v_placa then 'Ya ingresó ese cupo hoy, con la placa ' || v_e.placa || '.' end);
  end if;
  insert into public.metropolitano_parqueo_entradas (inscripcion, dia, placa, por) values (v_r.id, v_dia, v_placa, auth.uid())
  returning * into v_e;
  return v_quien || jsonb_build_object('ok', true, 'estado', 'entra', 'placa_leida', v_placa, 'entro', v_e.entro, 'entro_placa', v_e.placa);
end;
$$;
revoke execute on function public.metropolitano_parqueo_entrada(text, date) from public, anon;
grant execute on function public.metropolitano_parqueo_entrada(text, date) to authenticated;

-- ------------------------------------------------------------- 5. inscribir, corregir y ver
do $migracion$
declare
  cambios constant jsonb := jsonb_build_array(
    -- inscribir: las variables de los días pedidos.
    jsonb_build_array('public.metropolitano_inscribir(jsonb)',
      $a$  v_parq_leido boolean := false;$a$,
      $a$  v_parq_leido boolean := false;
  v_placa2 text;
  v_pdias date[];
  v_pedidos date[] := '{}';
  v_dia_lleno record;$a$),
    -- inscribir: las placas, los días y el precio por día.
    jsonb_build_array('public.metropolitano_inscribir(jsonb)',
      $a$      v_placas := v_placas || v_placa;
      r := r || jsonb_build_object('monto', (r->>'monto')::numeric + v_parq.precio_usd, 'parqueo', true, 'placa', v_placa, 'parqueo_usd', v_parq.precio_usd);$a$,
      $a$      -- La otra placa (opcional), por si un día viene en otro vehículo: el mismo espacio.
      v_placa2 := nullif(upper(regexp_replace(coalesce(x->>'placa2', ''), '[^A-Za-z0-9]', '', 'g')), '');
      if v_placa2 is not null and v_placa2 !~ '^[A-Z0-9]{2,10}$' then
        return jsonb_build_object('ok', false, 'persona', i, 'error', quien || 'revisa la otra placa (de 2 a 10 letras y números).');
      end if;
      if v_placa2 = v_placa then
        v_placa2 := null;
      end if;
      if v_placa2 is not null and v_placa2 = any (v_placas) then
        return jsonb_build_object('ok', false, 'persona', i, 'error', quien || 'la placa ' || v_placa2 || ' ya está en otra persona de esta inscripción: es un espacio por vehículo.');
      end if;
      if exists (select 1 from public.metropolitano_inscripciones m where m.estado = 'activa'
                  and (m.placa2 = v_placa or m.placa = v_placa2 or m.placa2 = v_placa2)) then
        return jsonb_build_object('ok', false, 'persona', i, 'error', quien || 'una de las placas ya tiene parqueo en otra inscripción.');
      end if;
      -- Los días que usa el espacio: de los del torneo, al menos uno.
      if jsonb_typeof(x->'parqueo_dias') is distinct from 'array'
         or exists (select 1 from jsonb_array_elements(x->'parqueo_dias') e
                     where jsonb_typeof(e) <> 'string' or e #>> '{}' !~ '^2026-12-[0-3][0-9]$') then
        return jsonb_build_object('ok', false, 'persona', i, 'error', quien || 'marca qué días usa el parqueo.');
      end if;
      select coalesce(array_agg(distinct (e #>> '{}')::date order by (e #>> '{}')::date), '{}') into v_pdias from jsonb_array_elements(x->'parqueo_dias') e;
      if cardinality(v_pdias) = 0 or not (v_pdias <@ array(select interno.metropolitano_parqueo_dias())) then
        return jsonb_build_object('ok', false, 'persona', i, 'error', quien || 'marca qué días usa el parqueo (del 26 al 30 de diciembre).');
      end if;
      v_placas := v_placas || v_placa || case when v_placa2 is not null then array[v_placa2] else '{}'::text[] end;
      v_pedidos := v_pedidos || v_pdias;
      r := r || jsonb_build_object('monto', (r->>'monto')::numeric + interno.metropolitano_parqueo_usd(cardinality(v_pdias), v_parq.precio_crc_dia),
        'parqueo', true, 'placa', v_placa, 'placa2', v_placa2, 'parqueo_dias', to_jsonb(v_pdias),
        'parqueo_usd', interno.metropolitano_parqueo_usd(cardinality(v_pdias), v_parq.precio_crc_dia));$a$),
    -- inscribir: los cupos, día por día.
    jsonb_build_array('public.metropolitano_inscribir(jsonb)',
      $a$  if cardinality(v_placas) > 0 then
    v_usados := interno.metropolitano_parqueo_usados();
    if v_usados + cardinality(v_placas) > v_parq.cupos then
      return jsonb_build_object('ok', false, 'error',
        case when v_usados >= v_parq.cupos then 'Ya no quedan espacios de parqueo: quita «Necesita parqueo» para mandar la inscripción.'
             else 'Solo quedan ' || (v_parq.cupos - v_usados) || ' espacios de parqueo y esta inscripción pide ' || cardinality(v_placas) || '.' end);
    end if;
  end if;$a$,
      $a$  -- Cada día por su lado: un día lleno no cierra los otros.
  if cardinality(v_pedidos) > 0 then
    select u.dia, u.usados, (select count(*) from unnest(v_pedidos) q where q = u.dia)::int as piden into v_dia_lleno
      from interno.metropolitano_parqueo_por_dia() u
     where u.usados + (select count(*) from unnest(v_pedidos) q where q = u.dia) > v_parq.cupos
     order by u.dia limit 1;
    if found then
      return jsonb_build_object('ok', false, 'error',
        case when v_dia_lleno.usados >= v_parq.cupos then 'El parqueo del ' || interno.metropolitano_dia(v_dia_lleno.dia) || ' ya está lleno: quita ese día para mandar la inscripción.'
             else 'Solo quedan ' || (v_parq.cupos - v_dia_lleno.usados) || ' espacios de parqueo el ' || interno.metropolitano_dia(v_dia_lleno.dia)
                  || ' y esta inscripción pide ' || v_dia_lleno.piden || '.' end);
    end if;
  end if;$a$),
    -- inscribir: se guardan la otra placa y los días.
    jsonb_build_array('public.metropolitano_inscribir(jsonb)',
      $a$codigo_descuento, descuento_pct, parqueo, placa, parqueo_usd, alimentacion,$a$,
      $a$codigo_descuento, descuento_pct, parqueo, placa, placa2, parqueo_dias, parqueo_usd, alimentacion,$a$),
    jsonb_build_array('public.metropolitano_inscribir(jsonb)',
      $a$coalesce((r->>'parqueo')::boolean, false), r->>'placa', coalesce((r->>'parqueo_usd')::numeric, 0),$a$,
      $a$coalesce((r->>'parqueo')::boolean, false), r->>'placa', r->>'placa2',
        coalesce(array(select jsonb_array_elements_text(case when jsonb_typeof(r->'parqueo_dias') = 'array' then r->'parqueo_dias' else '[]'::jsonb end))::date[], '{}'),
        coalesce((r->>'parqueo_usd')::numeric, 0),$a$),
    -- corregir: las dos placas (los días no: cambiarían el precio).
    jsonb_build_array('public.metropolitano_corregir(text,jsonb)',
      $a$  v_placa text;$a$,
      $a$  v_placa text;
  v_placa2 text;$a$),
    jsonb_build_array('public.metropolitano_corregir(text,jsonb)',
      $a$          raise exception '%revisa la placa del vehículo (de 2 a 10 letras y números).', quien;
        end if;
      end if;$a$,
      $a$          raise exception '%revisa la placa del vehículo (de 2 a 10 letras y números).', quien;
        end if;
      end if;
      -- La otra placa (opcional): borrarla es mandarla vacía.
      v_placa2 := v_r.placa2;
      if v_r.parqueo and x ? 'placa2' then
        v_placa2 := nullif(upper(regexp_replace(coalesce(x->>'placa2', ''), '[^A-Za-z0-9]', '', 'g')), '');
        if v_placa2 is not null and v_placa2 !~ '^[A-Z0-9]{2,10}$' then
          raise exception '%revisa la otra placa (de 2 a 10 letras y números).', quien;
        end if;
        if v_placa2 = v_placa then
          v_placa2 := null;
        end if;
      end if;
      if v_r.parqueo and (v_placa is distinct from v_r.placa or v_placa2 is distinct from v_r.placa2) then
        -- Con la fila del parqueo bloqueada, como al inscribir: ninguna placa en dos inscripciones.
        perform 1 from public.metropolitano_parqueo where id for update;
        if exists (select 1 from public.metropolitano_inscripciones m where m.estado = 'activa' and m.id <> v_r.id
                    and (m.placa in (v_placa, v_placa2) or m.placa2 in (v_placa, v_placa2))) then
          raise exception '%una de las placas ya tiene parqueo en otra inscripción.', quien;
        end if;
      end if;$a$),
    jsonb_build_array('public.metropolitano_corregir(text,jsonb)',
      $a$foto = v_foto, placa = v_placa, corregido_en = now(),$a$,
      $a$foto = v_foto, placa = v_placa, placa2 = v_placa2, corregido_en = now(),$a$),
    -- ver la inscripción con el enlace: la otra placa y los días.
    jsonb_build_array('public.metropolitano_mi_inscripcion(text)',
      $a$'parqueo', r.parqueo, 'placa', r.placa,$a$,
      $a$'parqueo', r.parqueo, 'placa', r.placa, 'placa2', r.placa2, 'parqueo_dias', r.parqueo_dias,$a$)
  );
  c jsonb;
  defs jsonb := '{}';
  f text;
  d text;
begin
  for c in select * from jsonb_array_elements(cambios) loop
    f := c->>0;
    d := coalesce(defs->>f, pg_get_functiondef(f::regprocedure));
    if position(c->>1 in d) = 0 then
      raise exception 'No encontré en % el texto «%»', f, c->>1;
    end if;
    defs := defs || jsonb_build_object(f, replace(d, c->>1, c->>2));
  end loop;
  for f, d in select key, value from jsonb_each_text(defs) loop
    execute d;
  end loop;
end
$migracion$;
