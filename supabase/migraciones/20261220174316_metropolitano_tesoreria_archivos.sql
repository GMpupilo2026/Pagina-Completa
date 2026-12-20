-- La revisión de pagos (el Excel con fotos y comprobantes), para bajarla desde la página de
-- tesorería (pedido del dueño, 20/12/2026).
--
-- Va en un bucket PRIVADO aparte: metropolitano-2026 recibe archivos de cualquiera que se
-- inscribe, hasta 10 MB y solo imágenes o PDF, y este Excel pesa más y no debe mezclarse.
-- Lo baja quien ya ve los pagos (interno.metropolitano_soy_tesoreria(): administración y la
-- lista de tesorería); lo sube, cambia y borra solo administración.
--
-- Ver «La revisión de pagos en Excel» en docs/decisiones/cuentas-y-formularios.md.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('metropolitano-tesoreria', 'metropolitano-tesoreria', false, 41943040,
  array['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'])
on conflict (id) do update set public = false, file_size_limit = 41943040,
  allowed_mime_types = array['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'];
create policy metropolitano_tesoreria_archivos_leer on storage.objects for select to authenticated
  using (bucket_id = 'metropolitano-tesoreria' and (select interno.metropolitano_soy_tesoreria()));
create policy metropolitano_tesoreria_archivos_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'metropolitano-tesoreria' and (select public.soy_admin()));
create policy metropolitano_tesoreria_archivos_update on storage.objects for update to authenticated
  using (bucket_id = 'metropolitano-tesoreria' and (select public.soy_admin()))
  with check (bucket_id = 'metropolitano-tesoreria' and (select public.soy_admin()));
create policy metropolitano_tesoreria_archivos_delete on storage.objects for delete to authenticated
  using (bucket_id = 'metropolitano-tesoreria' and (select public.soy_admin()));
