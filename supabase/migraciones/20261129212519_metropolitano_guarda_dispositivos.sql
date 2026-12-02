-- Metropolitano 2026: la guarda de dispositivos en la entrada de la sala.
--
-- Pedido del dueño (29/11/2026): en la sala de juego no se entra con
-- celulares ni otros aparatos; una persona con una mesa y una bodega los
-- guarda. «¿Cómo podríamos hacer para que salga bien y que no se pierda
-- nada?» → «Sí, arma todo».
--
-- El sistema es el del guardarropa, con el gafete encima:
--   - Cada cosa que se guarda va en una BOLSA NUMERADA, con una ficha partida
--     en dos: una mitad pegada a la bolsa y la otra para la persona (la
--     planilla de fichas la arma metropolitano-guarda.html en PDF).
--   - Al entregar, se escanea el QR del gafete (o se busca a la persona por
--     su nombre o su código MET-…) y se anota el número de bolsa y qué deja.
--     Quien no tiene inscripción (un papá, el público) se anota con su
--     nombre y su teléfono.
--   - Al retirar, se vuelve a buscar (QR, nombre o número de bolsa), la
--     pantalla dice qué bolsa y qué había adentro, y se anota cómo se
--     comprobó que era su dueño (gafete, ficha o identificación) y quién la
--     retiró si no fue la misma persona (el responsable de un menor).
--
-- 1. LA TABLA metropolitano_guarda: una fila por bolsa entregada, con su
--    estado (guardado, devuelto o anulado: una entrega anotada por error).
--    Dos índices únicos, no dos if: una bolsa no puede estar guardada dos
--    veces a la vez, y una persona inscrita no puede tener dos bolsas a la
--    vez (lo suyo va todo en la misma). Al devolverse, el número queda libre
--    para otra persona.
-- 2. QUIÉN LA USA: administración y el equipo organizador
--    (interno.metropolitano_en_equipo(), el de la checklist): la persona de
--    la mesa no tiene por qué administrar el sitio. La RLS deja leer solo a
--    ellos; nadie la escribe desde afuera, la escriben las funciones.
-- 3. LO QUE VE EL EQUIPO DE CADA INSCRITO (metropolitano_guarda_personas):
--    solo lo que hace falta en la mesa —el nombre, el código, el rol, la
--    delegación, la foto del gafete, si es menor y el nombre y el teléfono
--    de su responsable (quien puede retirar por él)— y del documento, los
--    últimos 4 dígitos (para comparar con la identificación de quien perdió
--    el gafete y la ficha), nada más: ni el pago, ni el hospedaje, ni los
--    contactos de los adultos.
-- 4. ENTREGAR, DEVOLVER Y DESHACER (metropolitano_guarda_entregar /
--    _devolver / _deshacer), con quién lo hizo y a qué hora.
--
-- No reparte permisos, accesos ni dinero: no va a la bitácora de auditoría.
-- Cada fila dice quién la entregó, quién la devolvió y cuándo.
--
-- Ver «La guarda de dispositivos» en docs/decisiones/cuentas-y-formularios.md.

-- ------------------------------------------------------------- 1. la tabla
create table public.metropolitano_guarda (
  id            uuid primary key default gen_random_uuid(),
  bolsa         int not null check (bolsa between 1 and 9999),
  inscripcion   uuid references public.metropolitano_inscripciones(id) on delete set null,
  -- El nombre se copia al entregar: así sirve también para quien no tiene inscripción.
  nombre        text not null check (length(btrim(nombre)) between 2 and 120),
  telefono      text check (telefono is null or length(telefono) between 4 and 40),
  que           text not null check (length(btrim(que)) between 2 and 300),
  estado        text not null default 'guardado' check (estado in ('guardado', 'devuelto', 'anulado')),
  entregado     timestamptz not null default now(),
  entregado_por uuid references public.profiles(id) on delete set null,
  devuelto      timestamptz,
  devuelto_por  uuid references public.profiles(id) on delete set null,
  -- Cómo se comprobó que era su dueño, y quién la retiró si no fue la misma persona.
  comprobo      text check (comprobo is null or comprobo in ('gafete', 'ficha', 'identificacion')),
  retiro        text check (retiro is null or length(btrim(retiro)) between 2 and 120),
  nota          text check (nota is null or length(nota) <= 300),
  check ((estado = 'devuelto') = (devuelto is not null)),
  check (estado <> 'devuelto' or comprobo is not null)
);
-- Una bolsa guardada, una sola vez; una persona inscrita, una sola bolsa a la vez.
create unique index metropolitano_guarda_bolsa_ocupada on public.metropolitano_guarda (bolsa) where estado = 'guardado';
create unique index metropolitano_guarda_una_por_persona on public.metropolitano_guarda (inscripcion)
  where estado = 'guardado' and inscripcion is not null;
create index metropolitano_guarda_por_inscripcion on public.metropolitano_guarda (inscripcion);
create index metropolitano_guarda_por_fecha on public.metropolitano_guarda (entregado desc);

-- ------------------------------------------------------------- 2. quién la ve
alter table public.metropolitano_guarda enable row level security;
create policy metropolitano_guarda_ver on public.metropolitano_guarda for select to authenticated
  using ((select interno.metropolitano_en_equipo()));
revoke all on table public.metropolitano_guarda from anon;
revoke insert, update, delete, truncate, references, trigger on table public.metropolitano_guarda from authenticated;
grant select on table public.metropolitano_guarda to authenticated;

-- ------------------------------------------------------------- 3. los inscritos, lo justo
create or replace function public.metropolitano_guarda_personas()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not coalesce((select interno.metropolitano_en_equipo()), false) then
    raise exception 'Solo administración y el equipo organizador usan la guarda de dispositivos.' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', m.id, 'numero', m.numero, 'codigo', 'MET-' || lpad(m.numero::text, 4, '0'),
             'nombre', m.nombre, 'apellidos', m.apellidos, 'nombre_fide', m.nombre_fide, 'titulo', m.titulo,
             'rol', m.rol, 'es_delegado', m.es_delegado, 'sexo', m.sexo, 'delegacion', m.delegacion, 'torneos', m.torneos,
             'foto', m.foto,
             'menor', m.nacimiento is not null and m.nacimiento > date '2026-12-26' - interval '18 years',
             'responsable', case when m.nacimiento is not null and m.nacimiento > date '2026-12-26' - interval '18 years'
                                 then jsonb_build_object('nombre', m.responsable->>'nombre', 'telefono', m.responsable->>'telefono') end,
             'documento4', nullif(right(regexp_replace(coalesce(m.documento, ''), '[^A-Za-z0-9]', '', 'g'), 4), ''))
           order by m.numero)
      from public.metropolitano_inscripciones m
     where m.estado = 'activa'), '[]'::jsonb);
end;
$$;
revoke execute on function public.metropolitano_guarda_personas() from public, anon;
grant execute on function public.metropolitano_guarda_personas() to authenticated;

-- ------------------------------------------------------------- 4. entregar
-- Con p_inscripcion, el nombre sale de la inscripción; sin ella, se escribe
-- (y el teléfono, para avisarle si se va sin retirar).
-- Contesta { ok, fila } o { ok: false, error }.
create or replace function public.metropolitano_guarda_entregar(p_bolsa int, p_inscripcion uuid, p_nombre text, p_telefono text, p_que text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_r public.metropolitano_inscripciones;
  v_nombre text := btrim(coalesce(p_nombre, ''));
  v_tel text := nullif(btrim(coalesce(p_telefono, '')), '');
  v_que text := btrim(coalesce(p_que, ''));
  v_otra public.metropolitano_guarda;
  v_g public.metropolitano_guarda;
begin
  if not coalesce((select interno.metropolitano_en_equipo()), false) then
    raise exception 'Solo administración y el equipo organizador usan la guarda de dispositivos.' using errcode = '42501';
  end if;
  if p_bolsa is null or p_bolsa < 1 or p_bolsa > 9999 then
    return jsonb_build_object('ok', false, 'error', 'Escribe el número de la bolsa (de 1 a 9999).');
  end if;
  if length(v_que) < 2 or length(v_que) > 300 then
    return jsonb_build_object('ok', false, 'error', 'Escribe qué deja en la bolsa (por ejemplo, «celular negro»).');
  end if;
  if p_inscripcion is not null then
    select * into v_r from public.metropolitano_inscripciones where id = p_inscripcion and estado = 'activa';
    if not found then
      return jsonb_build_object('ok', false, 'error', 'Esa inscripción no está activa.');
    end if;
    v_nombre := v_r.nombre || ' ' || v_r.apellidos;
    select * into v_otra from public.metropolitano_guarda where inscripcion = p_inscripcion and estado = 'guardado';
    if found then
      return jsonb_build_object('ok', false, 'error', v_nombre || ' ya tiene guardada la bolsa ' || v_otra.bolsa || ': lo nuevo va en esa misma bolsa.', 'bolsa', v_otra.bolsa);
    end if;
  elsif length(v_nombre) < 2 or length(v_nombre) > 120 then
    return jsonb_build_object('ok', false, 'error', 'Escribe el nombre de la persona que deja la bolsa.');
  end if;
  if v_tel is not null and (length(v_tel) < 4 or length(v_tel) > 40) then
    return jsonb_build_object('ok', false, 'error', 'Revisa el teléfono.');
  end if;
  select * into v_otra from public.metropolitano_guarda where bolsa = p_bolsa and estado = 'guardado';
  if found then
    return jsonb_build_object('ok', false, 'error', 'La bolsa ' || p_bolsa || ' ya está guardada, a nombre de ' || v_otra.nombre || ': usa otra.', 'ocupada', true);
  end if;
  begin
    insert into public.metropolitano_guarda (bolsa, inscripcion, nombre, telefono, que, entregado_por)
    values (p_bolsa, p_inscripcion, v_nombre, v_tel, v_que, auth.uid())
    returning * into v_g;
  exception when unique_violation then
    -- Otro celular de la mesa la anotó en el mismo instante.
    return jsonb_build_object('ok', false, 'error', 'Esa bolsa o esa persona se acaba de anotar en otro celular: vuelve a buscar.', 'ocupada', true);
  end;
  return jsonb_build_object('ok', true, 'fila', to_jsonb(v_g));
end;
$$;
revoke execute on function public.metropolitano_guarda_entregar(int, uuid, text, text, text) from public, anon;
grant execute on function public.metropolitano_guarda_entregar(int, uuid, text, text, text) to authenticated;

-- ------------------------------------------------------------- 5. devolver
-- p_comprobo: gafete, ficha o identificacion. p_retiro: quién la retiró, si
-- no fue la misma persona. Con identificación, la nota es obligatoria (qué
-- identificación y qué aparato describió).
create or replace function public.metropolitano_guarda_devolver(p_id uuid, p_comprobo text, p_retiro text, p_nota text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_g public.metropolitano_guarda;
  v_retiro text := nullif(btrim(coalesce(p_retiro, '')), '');
  v_nota text := nullif(btrim(coalesce(p_nota, '')), '');
begin
  if not coalesce((select interno.metropolitano_en_equipo()), false) then
    raise exception 'Solo administración y el equipo organizador usan la guarda de dispositivos.' using errcode = '42501';
  end if;
  if p_comprobo is null or p_comprobo not in ('gafete', 'ficha', 'identificacion') then
    return jsonb_build_object('ok', false, 'error', 'Marca cómo se comprobó que es su dueño: el gafete, la ficha o una identificación.');
  end if;
  if p_comprobo = 'identificacion' and v_nota is null then
    return jsonb_build_object('ok', false, 'error', 'Sin gafete ni ficha, anota en la nota qué identificación mostró y cómo describió lo que había en la bolsa.');
  end if;
  if v_retiro is not null and length(v_retiro) not between 2 and 120 then
    return jsonb_build_object('ok', false, 'error', 'Revisa el nombre de quien la retira.');
  end if;
  if v_nota is not null and length(v_nota) > 300 then
    return jsonb_build_object('ok', false, 'error', 'La nota va de hasta 300 letras.');
  end if;
  select * into v_g from public.metropolitano_guarda where id = p_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'No aparece esa bolsa.');
  end if;
  if v_g.estado <> 'guardado' then
    return jsonb_build_object('ok', false, 'error', case when v_g.estado = 'devuelto'
      then 'La bolsa ' || v_g.bolsa || ' ya se devolvió (otro celular de la mesa la marcó).'
      else 'Esa entrega se anuló.' end, 'fila', to_jsonb(v_g));
  end if;
  update public.metropolitano_guarda
     set estado = 'devuelto', devuelto = now(), devuelto_por = auth.uid(), comprobo = p_comprobo, retiro = v_retiro, nota = v_nota
   where id = p_id;
  -- Se vuelve a leer la fila (no el RETURNING): lo que quedó de verdad.
  select * into v_g from public.metropolitano_guarda where id = p_id;
  return jsonb_build_object('ok', true, 'fila', to_jsonb(v_g));
end;
$$;
revoke execute on function public.metropolitano_guarda_devolver(uuid, text, text, text) from public, anon;
grant execute on function public.metropolitano_guarda_devolver(uuid, text, text, text) to authenticated;

-- ------------------------------------------------------------- 6. deshacer
-- Una devolución marcada por error vuelve a «guardado» (si el número de la
-- bolsa no se le dio ya a otra persona); una entrega anotada por error queda
-- «anulada» (no se borra: queda quién la anotó).
create or replace function public.metropolitano_guarda_deshacer(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_g public.metropolitano_guarda;
begin
  if not coalesce((select interno.metropolitano_en_equipo()), false) then
    raise exception 'Solo administración y el equipo organizador usan la guarda de dispositivos.' using errcode = '42501';
  end if;
  select * into v_g from public.metropolitano_guarda where id = p_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'No aparece esa bolsa.');
  end if;
  if v_g.estado = 'devuelto' then
    begin
      update public.metropolitano_guarda
         set estado = 'guardado', devuelto = null, devuelto_por = null, comprobo = null, retiro = null, nota = null
       where id = p_id;
    exception when unique_violation then
      return jsonb_build_object('ok', false, 'error', 'La bolsa ' || v_g.bolsa || ' ya se le dio a otra persona (o esa persona ya tiene otra bolsa): no se puede deshacer.');
    end;
  elsif v_g.estado = 'guardado' then
    update public.metropolitano_guarda set estado = 'anulado' where id = p_id;
  else
    return jsonb_build_object('ok', false, 'error', 'Esa entrega ya estaba anulada.');
  end if;
  select * into v_g from public.metropolitano_guarda where id = p_id;
  return jsonb_build_object('ok', true, 'fila', to_jsonb(v_g));
end;
$$;
revoke execute on function public.metropolitano_guarda_deshacer(uuid) from public, anon;
grant execute on function public.metropolitano_guarda_deshacer(uuid) to authenticated;
