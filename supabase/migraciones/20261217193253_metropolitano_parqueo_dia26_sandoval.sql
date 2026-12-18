-- Metropolitano 2026: el día 26 en el parqueo de Junior Ariel Sandoval Fallas
-- (placa JSL811), a pedido del dueño (17/12/2026).
--
-- Se inscribió con el parqueo del 27 al 30 y el 17/12 pagó por SINPE ₡1 500
-- más («parqueo JSL811 dia 26»). Tesorería adjuntó ese comprobante a su envío,
-- pero ninguna pantalla deja cambiar `parqueo_dias` después de inscribirse
-- (solo lo escribe metropolitano_inscribir), así que se agrega acá.
--
-- El día se cobra al precio de hoy: `parqueo_usd` y `monto_usd` suben lo que
-- vale un día con interno.metropolitano_parqueo_usd() (la misma cuenta del
-- formulario) y `monto_crc` sube exacto ₡1 500 por día, como el parqueo en
-- colones. `pago_estado` no se toca (sigue verificado: no sale ningún correo).
-- El cupo del 26 se revisa antes: si estuviera lleno, no se cambia nada.
do $$
declare
  v_id constant uuid := '868a85d3-9594-4a19-a5a0-c2d700db302f';
  v_parq public.metropolitano_parqueo%rowtype;
  v_usados int;
  v_usd numeric;
begin
  select * into v_parq from public.metropolitano_parqueo limit 1 for update;
  select u.usados into v_usados from interno.metropolitano_parqueo_por_dia() u where u.dia = date '2026-12-26';
  if coalesce(v_usados, 0) >= v_parq.cupos then
    raise exception 'El parqueo del 26 ya está lleno.';
  end if;
  v_usd := interno.metropolitano_parqueo_usd(1, v_parq.precio_crc_dia);

  update public.metropolitano_inscripciones m
     set parqueo_dias = array(select distinct d from unnest(m.parqueo_dias || date '2026-12-26') d order by d),
         parqueo_usd = m.parqueo_usd + v_usd,
         monto_usd = m.monto_usd + v_usd,
         monto_crc = m.monto_crc + v_parq.precio_crc_dia
   where m.id = v_id
     and m.placa = 'JSL811'
     and m.parqueo
     and not (date '2026-12-26' = any (m.parqueo_dias));
  if not found then
    raise exception 'No encontré la inscripción de la placa JSL811 sin el día 26.';
  end if;
end $$;
