-- Metropolitano 2026: el tipo de cambio del Banco Central, no el fijo de ₡460
-- (pedido del dueño, 5/12/2026: «el tipo de cambio de los dólares, cuando se
-- aplique, hacerlo al tipo de cambio del banco central»).
--
-- * public.metropolitano_tipo_cambio: el tipo de cambio de referencia del BCCR
--   por día (venta y compra), como lo publica el Ministerio de Hacienda en
--   https://api.hacienda.go.cr/indicadores/tc/dolar. Se usa el de VENTA. Lo
--   lee cualquiera (es público); nadie lo escribe desde afuera.
-- * interno.metropolitano_tc_actualizar(), cada hora (cron
--   metropolitano-tipo-cambio): guarda la respuesta del pedido anterior y hace
--   uno nuevo con pg_net. Si Hacienda no contesta o contesta algo raro, se
--   queda el último que se guardó.
-- * interno.metropolitano_tc(): el de venta más reciente hasta hoy (hora de
--   Costa Rica); sin ninguno guardado, ₡460, el de las bases.
-- * public.metropolitano_tipo_cambio(): lo mismo para el formulario, con su fecha.
-- * metropolitano_inscribir() y interno.metropolitano_parqueo_usd() usan
--   interno.metropolitano_tc() en lugar de 460, y cada inscripción guarda el
--   tipo de cambio con que se calculó (`tipo_cambio`), para tesorería. La
--   licencia (₡5 000) y el parqueo (₡1 500 por día) siguen exactos en colones.
--
-- Ver «Los nacionales, en colones, y el tipo de cambio del BCCR» en
-- docs/decisiones/cuentas-y-formularios.md.

create table public.metropolitano_tipo_cambio (
  fecha  date primary key,
  venta  numeric(10, 2) not null check (venta between 300 and 1000),
  compra numeric(10, 2) check (compra between 300 and 1000),
  leido  timestamptz not null default now()
);
alter table public.metropolitano_tipo_cambio enable row level security;
create policy metropolitano_tipo_cambio_leer on public.metropolitano_tipo_cambio for select to anon, authenticated using (true);
revoke insert, update, delete, truncate on public.metropolitano_tipo_cambio from anon, authenticated;
grant select on public.metropolitano_tipo_cambio to anon, authenticated;

alter table public.metropolitano_inscripciones add column tipo_cambio numeric(10, 2);

-- Los pedidos a Hacienda que todavía no se leyeron (pg_net contesta después).
create table interno.metropolitano_tc_pedidos (
  id     bigint primary key,
  pedido timestamptz not null default now()
);

create or replace function interno.metropolitano_tc()
returns numeric
language sql
stable
security definer
set search_path to ''
as $$
  select coalesce((select t.venta from public.metropolitano_tipo_cambio t
                    where t.fecha <= (now() at time zone 'America/Costa_Rica')::date
                    order by t.fecha desc limit 1), 460);
$$;
revoke execute on function interno.metropolitano_tc() from public, anon;

create or replace function public.metropolitano_tipo_cambio()
returns jsonb
language sql
stable
security definer
set search_path to ''
as $$
  select coalesce((select jsonb_build_object('venta', t.venta, 'fecha', t.fecha) from public.metropolitano_tipo_cambio t
                    where t.fecha <= (now() at time zone 'America/Costa_Rica')::date
                    order by t.fecha desc limit 1),
                  jsonb_build_object('venta', 460, 'fecha', null));
$$;
revoke execute on function public.metropolitano_tipo_cambio() from public;
grant execute on function public.metropolitano_tipo_cambio() to anon, authenticated;

create or replace function interno.metropolitano_tc_actualizar()
returns void
language plpgsql
security definer
set search_path to ''
as $$
declare
  r record;
  j jsonb;
begin
  for r in select q.id, q.pedido, h.status_code, h.content
             from interno.metropolitano_tc_pedidos q left join net._http_response h on h.id = q.id loop
    if r.status_code = 200 then
      begin
        j := r.content::jsonb;
        insert into public.metropolitano_tipo_cambio (fecha, venta, compra)
        values ((j #>> '{venta,fecha}')::date, (j #>> '{venta,valor}')::numeric, nullif(j #>> '{compra,valor}', '')::numeric)
        on conflict (fecha) do update set venta = excluded.venta, compra = excluded.compra, leido = now();
      exception when others then
        null;   -- una respuesta rara no borra el último bueno
      end;
    end if;
    if r.status_code is not null or r.pedido < now() - interval '1 hour' then
      delete from interno.metropolitano_tc_pedidos where id = r.id;
    end if;
  end loop;
  insert into interno.metropolitano_tc_pedidos (id)
  select net.http_get('https://api.hacienda.go.cr/indicadores/tc/dolar');
end;
$$;
revoke execute on function interno.metropolitano_tc_actualizar() from public, anon, authenticated;

select cron.schedule('metropolitano-tipo-cambio', '12 * * * *', 'select interno.metropolitano_tc_actualizar()');

create or replace function interno.metropolitano_parqueo_usd(p_dias integer, p_crc integer)
returns numeric
language sql
stable
as $$
  select round(greatest(coalesce(p_dias, 0), 0) * greatest(coalesce(p_crc, 0), 0) / interno.metropolitano_tc(), 2);
$$;

do $migracion$
declare
  d text;
  par record;
begin
  d := pg_get_functiondef('public.metropolitano_inscribir(jsonb)'::regprocedure);
  for par in select * from (values
    (1, $a$  v_tal_vez jsonb;
begin
$a$, $b$  v_tal_vez jsonb;
  -- El tipo de cambio de venta del BCCR de hoy (desde el 5/12/2026; antes era fijo, el de las bases).
  v_tc numeric := interno.metropolitano_tc();
begin
$b$),
    (2, $a$        pago_metodo, pago_referencia, pago_fecha, pago_hora, monto_usd, monto_crc, comprobante, foto,
$a$, $b$        tipo_cambio, pago_metodo, pago_referencia, pago_fecha, pago_hora, monto_usd, monto_crc, comprobante, foto,
$b$),
    (3, $a$        v_metodo, nullif(btrim(coalesce(p->>'pago_referencia', '')), ''),
$a$, $b$        v_tc, v_metodo, nullif(btrim(coalesce(p->>'pago_referencia', '')), ''),
$b$)
  ) as t(n, viejo, nuevo) loop
    if array_length(string_to_array(d, par.viejo), 1) <> 2 then
      raise exception 'inscribir: el reemplazo % no aparece exactamente una vez', par.n;
    end if;
    d := replace(d, par.viejo, par.nuevo);
  end loop;
  -- Los 460 que quedan son todos el tipo de cambio (la licencia, el parqueo y el total en colones).
  if (select count(*) from regexp_matches(d, '\m460\M', 'g')) <> 9 then
    raise exception 'inscribir: se esperaban 9 apariciones de 460';
  end if;
  d := regexp_replace(d, '\m460\M', 'v_tc', 'g');
  execute d;
end
$migracion$;

-- El primer pedido, para no esperar a la hora en punto.
select interno.metropolitano_tc_actualizar();
