-- La lista de FIDE completa, en la base, para buscar sin esperar a FIDE.
--
-- Pedido del dueño (5/12/2026): «podemos bajar la lista de fide actualizada y
-- que la busque sin tener que esperar al servidor». ratings.fide.com deja de
-- contestarle a la Edge Function desde algunas regiones (el 5/12, a us-west-1),
-- y cada búsqueda esperaba hasta 15 s para decir «FIDE no contestó». FIDE
-- publica su lista completa cada mes (players_list.zip, ~2 millones de
-- jugadores); el flujo .github/workflows/fide-lista.yml la baja y la carga con
-- herramientas/fide-lista-cargar.js.
--
-- - interno.fide_jugadores: un jugador por fila, como viene en la lista (ID,
--   nombre «Apellidos, Nombre», federación, sexo, título, año de nacimiento,
--   los tres Elo y si está inactivo). Es información pública de FIDE. Vive en
--   `interno`: desde afuera solo se lee con public.fide_buscar().
-- - interno.fide_lista: de qué mes es la lista cargada (una sola fila).
-- - interno.fide_normal(): el nombre en minúsculas, sin tildes ni signos; el
--   índice de trigramas va sobre esto, y la búsqueda escribe lo mismo.
-- - public.fide_buscar(q): hasta 50 jugadores (y si hay más) por el ID o por
--   palabras del nombre en cualquier orden (cada una de 3 letras o más: con
--   menos, el índice no sirve y la consulta pasaría de los 3 s de anon). Sin
--   lista cargada contesta `periodo: null` y el navegador le pregunta a FIDE.
--   Es SECURITY DEFINER y la puede llamar anon: la inscripción del
--   Metropolitano es sin cuenta, y lo que devuelve ya lo publica FIDE.
-- - La carga: interno.fide_lista_preparar() arma una tabla nueva vacía, el
--   cargador la llena por pedazos, interno.fide_lista_indexar() le pone la
--   llave y el índice, e interno.fide_lista_publicar() la cambia por la vieja
--   de una vez (nunca hay una lista a medias a la vista) si trae al menos el
--   mínimo de jugadores y el 90 % de la anterior. Solo las corre la API de
--   administración (el rol postgres): sin execute para nadie más.
--
-- Ver «La lista de FIDE en la base» en docs/decisiones/juegos-y-torneos.md.

create extension if not exists pg_trgm with schema extensions;

create or replace function interno.fide_normal(t text) returns text
  language sql immutable parallel safe
  set search_path = ''
as $$
  select btrim(regexp_replace(lower(translate(coalesce(t, ''),
    'ÁÀÂÄÃÉÈÊËÍÌÎÏÓÒÔÖÕÚÙÛÜÑÇáàâäãéèêëíìîïóòôöõúùûüñç',
    'AAAAAEEEEIIIIOOOOOUUUUNCaaaaaeeeeiiiiooooouuuunc')), '[^a-z0-9]+', ' ', 'g'))
$$;

create table interno.fide_jugadores (
  fide_id bigint primary key,
  nombre text not null,
  fed text not null default '',
  sexo text not null default '',
  titulo text not null default '',
  nacimiento smallint,
  estandar smallint,
  rapido smallint,
  blitz smallint,
  inactivo boolean not null default false
);
alter table interno.fide_jugadores enable row level security;
create index fide_jugadores_nombre_trgm on interno.fide_jugadores
  using gin (interno.fide_normal(nombre) extensions.gin_trgm_ops);

create table interno.fide_lista (
  id smallint primary key default 1 check (id = 1),
  periodo text,
  version text,
  jugadores integer,
  cargada_en timestamptz
);
alter table interno.fide_lista enable row level security;
insert into interno.fide_lista (id) values (1);

create or replace function public.fide_buscar(p_q text) returns jsonb
  language plpgsql stable security definer
  set search_path = ''
as $$
declare
  v_lista interno.fide_lista;
  v_q text := interno.fide_normal(left(coalesce(p_q, ''), 80));
  v_palabras text[];
  v_sql text;
  v_filas jsonb;
  v_n integer;
begin
  select * into v_lista from interno.fide_lista where id = 1;
  if v_lista.periodo is null then
    return jsonb_build_object('periodo', null, 'filas', '[]'::jsonb, 'hayMas', false);
  end if;
  if v_q ~ '^[0-9]{3,12}$' then
    v_sql := 'select j.* from interno.fide_jugadores j where j.fide_id = ' || v_q::bigint;
  else
    v_palabras := array(select w from unnest(string_to_array(v_q, ' ')) w where length(w) >= 3 limit 4);
    if cardinality(v_palabras) = 0 then
      return jsonb_build_object('periodo', v_lista.periodo, 'filas', '[]'::jsonb, 'hayMas', false);
    end if;
    v_sql := 'select j.* from interno.fide_jugadores j where '
      || (select string_agg('interno.fide_normal(j.nombre) like ' || quote_literal('%' || w || '%'), ' and ') from unnest(v_palabras) w)
      || ' order by (interno.fide_normal(j.nombre) like ' || quote_literal(v_palabras[1] || '%') || ') desc, j.inactivo, j.nombre';
  end if;
  execute 'select coalesce(jsonb_agg(jsonb_build_object(''fideId'', x.fide_id::text, ''nombre'', x.nombre, ''titulo'', x.titulo,'
    || ' ''fed'', x.fed, ''sexo'', x.sexo, ''nacimiento'', x.nacimiento, ''club'', '''', ''nacional'', null,'
    || ' ''estandar'', x.estandar, ''rapido'', x.rapido, ''blitz'', x.blitz, ''inactivo'', x.inactivo)), ''[]''::jsonb), count(*)'
    || ' from (' || v_sql || ' limit 51) x'
    into v_filas, v_n;
  if v_n > 50 then v_filas := v_filas - 50; end if;
  return jsonb_build_object('periodo', v_lista.periodo, 'filas', v_filas, 'hayMas', v_n > 50);
end;
$$;
revoke execute on function public.fide_buscar(text) from public;
grant execute on function public.fide_buscar(text) to anon, authenticated;

create or replace function interno.fide_lista_preparar() returns void
  language plpgsql
  set search_path = ''
as $$
begin
  drop table if exists interno.fide_jugadores_nueva;
  create table interno.fide_jugadores_nueva (like interno.fide_jugadores including defaults including constraints);
end;
$$;

create or replace function interno.fide_lista_indexar() returns void
  language plpgsql
  set search_path = ''
  set statement_timeout = '15min'
as $$
begin
  alter table interno.fide_jugadores_nueva add constraint fide_jugadores_nueva_pkey primary key (fide_id);
  create index fide_jugadores_nueva_nombre_trgm on interno.fide_jugadores_nueva
    using gin (interno.fide_normal(nombre) extensions.gin_trgm_ops);
  analyze interno.fide_jugadores_nueva;
end;
$$;

create or replace function interno.fide_lista_publicar(p_periodo text, p_version text, p_minimo integer) returns integer
  language plpgsql
  set search_path = ''
as $$
declare
  v_nuevos integer;
  v_antes integer;
begin
  select count(*) into v_nuevos from interno.fide_jugadores_nueva;
  select coalesce(jugadores, 0) into v_antes from interno.fide_lista where id = 1;
  if v_nuevos < p_minimo or v_nuevos < v_antes * 0.9 then
    raise exception 'La lista nueva trae % jugadores (mínimo %, antes %): no se publica.', v_nuevos, p_minimo, v_antes;
  end if;
  if not exists (select 1 from pg_indexes where schemaname = 'interno' and indexname = 'fide_jugadores_nueva_nombre_trgm') then
    raise exception 'A la lista nueva le falta el índice (interno.fide_lista_indexar).';
  end if;
  drop table interno.fide_jugadores;
  alter table interno.fide_jugadores_nueva rename to fide_jugadores;
  alter index interno.fide_jugadores_nueva_pkey rename to fide_jugadores_pkey;
  alter index interno.fide_jugadores_nueva_nombre_trgm rename to fide_jugadores_nombre_trgm;
  alter table interno.fide_jugadores enable row level security;
  update interno.fide_lista set periodo = p_periodo, version = p_version, jugadores = v_nuevos, cargada_en = now() where id = 1;
  return v_nuevos;
end;
$$;

revoke execute on function interno.fide_normal(text) from public, anon, authenticated;
revoke execute on function interno.fide_lista_preparar() from public, anon, authenticated;
revoke execute on function interno.fide_lista_indexar() from public, anon, authenticated;
revoke execute on function interno.fide_lista_publicar(text, text, integer) from public, anon, authenticated;
