-- centroamericano_dgt_usb no se lee ni se escribe desde afuera: la escribe
-- centroamericano_dgt_publicar (security definer) y la lee la Edge Function
-- con la clave de servicio. La RLS sin políticas ya cierra las filas, pero no
-- TRUNCATE (que la RLS no mira): se quitan los permisos que Supabase da por
-- defecto a anon y authenticated, como en las demás tablas de la Mesa.
revoke all on table public.centroamericano_dgt_usb from anon, authenticated;
