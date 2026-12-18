-- Metropolitano 2026: la lista de ID FIDE sin recargo pasa a una tabla que
-- administración edita desde metropolitano-inscritos.html.
--
-- Pedido del dueño (17/12/2026), después de 20261218000147: «poder modificarlo
-- manualmente en caso de que pase de nuevo». Hasta ahora la lista estaba
-- escrita en interno.metropolitano_persona() y en js/metropolitano-reglas.js:
-- agregar a alguien pedía una migración.
--
-- 1. public.metropolitano_sin_recargo (fide_id, nombre, nota, quién y cuándo),
--    con los seis de 20261218000147. Administración la lee; nadie la escribe
--    desde afuera (sin permisos de escritura, TRUNCATE incluido): la escriben
--    las funciones del punto 2. Reparte dinero, así que la bitácora la anota.
-- 2. metropolitano_sin_recargo_poner(p_fide, p_nombre, p_nota) y
--    metropolitano_sin_recargo_quitar(p_fide): solo administración.
-- 3. metropolitano_sin_recargo_es(p_fide): ¿este ID FIDE va sin recargo? La
--    pregunta el formulario público (anon) para mostrar el monto justo; solo
--    dice sí o no de un ID, como fca_licencia_estado.
-- 4. interno.metropolitano_persona() mira la tabla en vez de la lista escrita,
--    e interno.metropolitano_torneos_cambio() también (agregar un clásico con
--    el enlace o desde la lista, del 17 al 20).
--
-- Ver «Sin recargo para quien se apuntó a tiempo por otro lado» en
-- docs/decisiones/cuentas-y-formularios.md.

-- ------------------------------------------------------------------ 1. tabla
create table public.metropolitano_sin_recargo (
  fide_id    text primary key check (fide_id ~ '^[0-9]{4,10}$'),
  nombre     text check (char_length(nombre) <= 160),
  nota       text check (char_length(nota) <= 300),
  creado     timestamptz not null default now(),
  creado_por uuid references auth.users (id) on delete set null
);
comment on table public.metropolitano_sin_recargo is
  'ID FIDE que se inscriben sin el 30 % de recargo de la tardía (se apuntaron a tiempo por otro lado). La escriben metropolitano_sin_recargo_poner/quitar.';
alter table public.metropolitano_sin_recargo enable row level security;
create policy metropolitano_sin_recargo_ver on public.metropolitano_sin_recargo for select to authenticated
  using ((select public.soy_admin()));
revoke all on table public.metropolitano_sin_recargo from anon;
revoke insert, update, delete, truncate, references, trigger on table public.metropolitano_sin_recargo from authenticated;
grant select on table public.metropolitano_sin_recargo to authenticated;
create trigger auditar after insert or delete or update on public.metropolitano_sin_recargo
  for each row execute function interno.auditar('fide_id', 'nombre', 'nota');

insert into public.metropolitano_sin_recargo (fide_id, nombre, nota) values
  ('6544339', 'Juan Marvez', 'Se había inscrito a tiempo; llenó el formulario el 17/12.'),
  ('6504892', 'Carlos Murillo', 'Se había inscrito a tiempo; llenó el formulario el 17/12.'),
  ('6501079', 'Jaime Murillo', 'Se había inscrito a tiempo; falta que llene el formulario.'),
  ('6502032', 'Arostegui González, Ricardo', 'Se había inscrito a tiempo; falta que llene el formulario.'),
  ('6502458', 'Moreno Aquino, Ricardo Antonio', 'Se había inscrito a tiempo; falta que llene el formulario.'),
  ('6503365', 'Moreno Montero, Jesús Alonso', 'Se había inscrito a tiempo; falta que llene el formulario.');

-- --------------------------------------------------------- 2. poner y quitar
create function public.metropolitano_sin_recargo_poner(p_fide text, p_nombre text, p_nota text)
returns public.metropolitano_sin_recargo
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_fide text := btrim(coalesce(p_fide, ''));
  r public.metropolitano_sin_recargo;
begin
  if not coalesce((select public.soy_admin()), false) then
    raise exception 'Solo administración decide quién va sin recargo.' using errcode = '42501';
  end if;
  if v_fide !~ '^[0-9]{4,10}$' then
    raise exception 'El ID FIDE son de 4 a 10 números.';
  end if;
  if char_length(coalesce(p_nombre, '')) > 160 or char_length(coalesce(p_nota, '')) > 300 then
    raise exception 'El nombre va hasta 160 caracteres y la nota hasta 300.';
  end if;
  insert into public.metropolitano_sin_recargo (fide_id, nombre, nota, creado_por)
  values (v_fide, nullif(btrim(coalesce(p_nombre, '')), ''), nullif(btrim(coalesce(p_nota, '')), ''), (select auth.uid()))
  on conflict (fide_id) do update set nombre = excluded.nombre, nota = excluded.nota;
  select * into r from public.metropolitano_sin_recargo where fide_id = v_fide;
  return r;
end;
$$;
revoke execute on function public.metropolitano_sin_recargo_poner(text, text, text) from public, anon;
grant execute on function public.metropolitano_sin_recargo_poner(text, text, text) to authenticated;

create function public.metropolitano_sin_recargo_quitar(p_fide text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not coalesce((select public.soy_admin()), false) then
    raise exception 'Solo administración decide quién va sin recargo.' using errcode = '42501';
  end if;
  delete from public.metropolitano_sin_recargo where fide_id = btrim(coalesce(p_fide, ''));
end;
$$;
revoke execute on function public.metropolitano_sin_recargo_quitar(text) from public, anon;
grant execute on function public.metropolitano_sin_recargo_quitar(text) to authenticated;

-- ------------------------------------------------- 3. la pregunta del público
create function public.metropolitano_sin_recargo_es(p_fide text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.metropolitano_sin_recargo s where s.fide_id = btrim(coalesce(p_fide, '')));
$$;
revoke execute on function public.metropolitano_sin_recargo_es(text) from public;
grant execute on function public.metropolitano_sin_recargo_es(text) to anon, authenticated;

-- ------------------------------------------ 4. las funciones que cobran miran la tabla
do $migracion$
declare
  cambios constant jsonb := jsonb_build_array(
    jsonb_build_array('interno.metropolitano_persona(jsonb,date,text,boolean)',
      $a$  -- Sin recargo para quien se apuntó a tiempo por otro lado (pedido del dueño, 17/12/2026):
  -- la misma lista que SIN_RECARGO_FIDE en js/metropolitano-reglas.js.
  v_recargo := hoy > date '2026-12-16' and hoy <= date '2026-12-20'
               and not coalesce(v_fide = any (array['6544339', '6504892', '6501079', '6502032', '6502458', '6503365']), false);$a$,
      $a$  -- Sin recargo para quien se apuntó a tiempo por otro lado (pedido del dueño, 17/12/2026):
  -- los ID FIDE de metropolitano_sin_recargo, que administración edita.
  v_recargo := hoy > date '2026-12-16' and hoy <= date '2026-12-20'
               and not exists (select 1 from public.metropolitano_sin_recargo s where s.fide_id = v_fide);$a$),
    jsonb_build_array('interno.metropolitano_torneos_cambio(uuid,text[],text,uuid,boolean)',
      $a$  v_recargo := hoy > date '2026-12-16' and hoy <= date '2026-12-20';$a$,
      $a$  v_recargo := hoy > date '2026-12-16' and hoy <= date '2026-12-20'
               and not exists (select 1 from public.metropolitano_sin_recargo s where s.fide_id = v.fide_id);$a$),
    jsonb_build_array('interno.metropolitano_torneos_cambio(uuid,text[],text,uuid,boolean)',
      $a$  v_recargo := v_dia > date '2026-12-16' and v_dia <= date '2026-12-20';$a$,
      $a$  v_recargo := v_dia > date '2026-12-16' and v_dia <= date '2026-12-20'
               and not exists (select 1 from public.metropolitano_sin_recargo s where s.fide_id = v.fide_id);$a$)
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
