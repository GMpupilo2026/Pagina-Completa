-- Crear el QR de un encargado (transmisión o Fair Play) daba «permission denied
-- for table centroamericano_tx_enlaces» (lo vio el dueño el 19/12/2026, en
-- «Jaque en Pijamas II»). Las dos tablas dan permisos por COLUMNA (insert
-- (nombre, vence)), y 20261208180731_centroamericano_enlaces_practica agregó
-- `practica` sin darle el suyo: la página la manda en cada insert, así que
-- desde ese día no se pudo crear ningún QR. Solo al crearla: después no se
-- cambia (un QR de práctica no se vuelve real). Quién puede crear lo siguen
-- decidiendo las políticas (centroamericano_*_enlaces_crear).
grant insert (practica) on public.centroamericano_tx_enlaces to authenticated;
grant insert (practica) on public.centroamericano_fp_enlaces to authenticated;
