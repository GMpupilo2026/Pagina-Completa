-- Metropolitano 2026: quién tiene la llave de cada habitación del albergue.
--
-- Pedido del dueño (24/12/2026): «Agregar al guarda de dispositivos un
-- espacio donde pueda anotar quién tiene la llave de habitaciones o si la
-- tenemos nosotros».
--
-- 1. LA TABLA metropolitano_llaves: una fila por movimiento de una llave
--    («la tenemos nosotros» o «se la llevó tal persona»). Quién la tiene
--    ahora es el último movimiento de esa habitación: no se guarda aparte. Una
--    habitación sin movimientos está «sin anotar», que no es lo mismo que
--    tenerla nosotros. Un error se corrige con otro movimiento.
-- 2. QUIÉN LA USA: los mismos de la guarda
--    (interno.metropolitano_puede('guarda')): administración, el equipo
--    organizador y los celulares con esa tarea. Nadie la escribe desde
--    afuera; la escriben las funciones.
-- 3. LO QUE SE VE: las habitaciones que se nos prestan (número y piso) y el
--    movimiento de su llave. NO dice quién duerme en cada habitación: eso es
--    del albergue, y no se muestra hasta que el dueño lo confirma.
-- 4. Dos celulares a la vez: quien anota manda el último movimiento que vio
--    (p_visto); si otro anotó algo mientras tanto, no se pisa.
--
-- No reparte permisos, accesos ni dinero: no va a la bitácora de auditoría.
-- Cada fila dice quién la anotó y cuándo.
--
-- Ver «Las llaves de las habitaciones» en docs/decisiones/cuentas-y-formularios.md.

create table public.metropolitano_llaves (
  id          bigint generated always as identity primary key,
  cuarto      text not null references public.metropolitano_albergue_cuartos(numero) on delete cascade,
  nosotros    boolean not null,
  inscripcion uuid references public.metropolitano_inscripciones(id) on delete set null,
  -- El nombre se copia: sirve también para quien no tiene inscripción.
  nombre      text check (nombre is null or length(btrim(nombre)) between 2 and 250),
  nota        text check (nota is null or length(nota) <= 300),
  anotado     timestamptz not null default now(),
  anotado_por uuid references public.profiles(id) on delete set null,
  check (nosotros = (nombre is null)),
  check (not nosotros or inscripcion is null)
);
create index metropolitano_llaves_por_cuarto on public.metropolitano_llaves (cuarto, id desc);
create index metropolitano_llaves_por_inscripcion on public.metropolitano_llaves (inscripcion);
create index metropolitano_llaves_por_quien on public.metropolitano_llaves (anotado_por);

alter table public.metropolitano_llaves enable row level security;
create policy metropolitano_llaves_ver on public.metropolitano_llaves for select to authenticated
  using ((select interno.metropolitano_puede('guarda')));
revoke all on table public.metropolitano_llaves from anon, authenticated;
grant select on table public.metropolitano_llaves to authenticated;

-- Las habitaciones con los movimientos de su llave, del último al primero
-- (los 10 últimos): el primero dice quién la tiene.
create or replace function public.metropolitano_llaves_ver()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not coalesce((select interno.metropolitano_puede('guarda')), false) then
    raise exception 'Solo administración y el equipo organizador usan la guarda.' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('cuarto', c.numero, 'piso', c.piso, 'movimientos', coalesce((
             select jsonb_agg(jsonb_build_object('id', l.id, 'nosotros', l.nosotros, 'inscripcion', l.inscripcion,
                                                 'nombre', l.nombre, 'nota', l.nota, 'anotado', l.anotado) order by l.id desc)
               from (select * from public.metropolitano_llaves x where x.cuarto = c.numero order by x.id desc limit 10) l), '[]'::jsonb))
           order by c.piso, c.orden)
      from public.metropolitano_albergue_cuartos c
     where c.tipo = 'habitacion' and c.se_presta), '[]'::jsonb);
end;
$$;
revoke execute on function public.metropolitano_llaves_ver() from public, anon;
grant execute on function public.metropolitano_llaves_ver() to authenticated;

-- Anotar un movimiento. Contesta { ok } o { ok: false, error }.
create or replace function public.metropolitano_llaves_anotar(p_cuarto text, p_nosotros boolean, p_inscripcion uuid, p_nombre text, p_nota text, p_visto bigint)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_nombre text := nullif(btrim(coalesce(p_nombre, '')), '');
  v_nota text := nullif(btrim(coalesce(p_nota, '')), '');
  v_ultimo bigint;
begin
  if not coalesce((select interno.metropolitano_puede('guarda')), false) then
    raise exception 'Solo administración y el equipo organizador usan la guarda.' using errcode = '42501';
  end if;
  if p_nosotros is null then
    return jsonb_build_object('ok', false, 'error', 'Marca si la llave la tenemos nosotros o quién se la lleva.');
  end if;
  if length(v_nota) > 300 then
    return jsonb_build_object('ok', false, 'error', 'La nota va de hasta 300 letras.');
  end if;
  if p_nosotros then
    v_nombre := null;
  elsif p_inscripcion is not null then
    select btrim(m.nombre || ' ' || m.apellidos) into v_nombre
      from public.metropolitano_inscripciones m where m.id = p_inscripcion and m.estado = 'activa';
    if not found then
      return jsonb_build_object('ok', false, 'error', 'Esa inscripción no está activa.');
    end if;
  elsif v_nombre is null or length(v_nombre) not between 2 and 120 then
    return jsonb_build_object('ok', false, 'error', 'Escribe el nombre de quien se lleva la llave.');
  end if;
  -- La habitación bloqueada: dos celulares no anotan la misma llave a la vez.
  perform 1 from public.metropolitano_albergue_cuartos c
    where c.numero = p_cuarto and c.tipo = 'habitacion' and c.se_presta for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'No aparece esa habitación.');
  end if;
  select max(l.id) into v_ultimo from public.metropolitano_llaves l where l.cuarto = p_cuarto;
  if v_ultimo is distinct from p_visto then
    return jsonb_build_object('ok', false, 'cambio', true, 'error', 'La llave de la ' || p_cuarto || ' se acaba de anotar en otro celular: revisa quién la tiene ahora.');
  end if;
  insert into public.metropolitano_llaves (cuarto, nosotros, inscripcion, nombre, nota, anotado_por)
  values (p_cuarto, p_nosotros, case when p_nosotros then null else p_inscripcion end, v_nombre, v_nota, (select auth.uid()));
  return jsonb_build_object('ok', true);
end;
$$;
revoke execute on function public.metropolitano_llaves_anotar(text, boolean, uuid, text, text, bigint) from public, anon;
grant execute on function public.metropolitano_llaves_anotar(text, boolean, uuid, text, text, bigint) to authenticated;

-- Al recibir el juego de llaves: todas las que están sin anotar, a «la
-- tenemos nosotros» de una vez. No toca las que ya tienen algo anotado.
create or replace function public.metropolitano_llaves_recibir()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_n int;
begin
  if not coalesce((select interno.metropolitano_puede('guarda')), false) then
    raise exception 'Solo administración y el equipo organizador usan la guarda.' using errcode = '42501';
  end if;
  perform 1 from public.metropolitano_albergue_cuartos c
    where c.tipo = 'habitacion' and c.se_presta order by c.numero for update;
  insert into public.metropolitano_llaves (cuarto, nosotros, anotado_por)
  select c.numero, true, (select auth.uid()) from public.metropolitano_albergue_cuartos c
   where c.tipo = 'habitacion' and c.se_presta
     and not exists (select 1 from public.metropolitano_llaves l where l.cuarto = c.numero);
  get diagnostics v_n = row_count;
  return jsonb_build_object('ok', true, 'cuantas', v_n);
end;
$$;
revoke execute on function public.metropolitano_llaves_recibir() from public, anon;
grant execute on function public.metropolitano_llaves_recibir() to authenticated;
